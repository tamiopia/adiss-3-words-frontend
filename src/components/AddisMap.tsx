"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import * as MapComponents from "@/components/ui/map";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Copy, Twitter, MessageCircle, Mail, Search, Loader2, MapPin, Grid3X3, Navigation, Route, Layers, Sun, Moon } from "lucide-react";
import { cn } from "@/lib/utils";

// Destructure with aliases to avoid conflicts
const { 
  Map: AddisMapComponent, 
  MapControls, 
  useMap,
  MapMarker,
  MarkerContent,
  MarkerPopup,
  MapRoute
} = MapComponents;

// Addis Ababa boundaries
const ADDIS_BOUNDS = {
  north: 9.2,
  south: 8.8,
  east: 38.9,
  west: 38.6,
};

// Map style options
const MAP_STYLES = {
  light: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
  dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
  streets: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
  minimal: "https://basemaps.cartocdn.com/gl/light_matter_gl-style/style.json",
  voyager: "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json",
  osm: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json"
};

const MAP_STYLE_NAMES = {
  light: "Light",
  dark: "Night", 
  streets: "Streets",
  minimal: "Minimal",
  voyager: "Voyager",
  osm: "OpenStreetMap"
};

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080";


// Get OSRM route between two points
async function getOSRMRoute(start: [number, number], end: [number, number], profile: "driving" | "cycling" | "walking") {
  try {
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/${profile}/${start[0]},${start[1]};${end[0]},${end[1]}?overview=full&geometries=geojson`
    );
    const data = await response.json();
    
    if (data.routes && data.routes.length > 0) {
      return data.routes[0].geometry.coordinates;
    }
    return null;
  } catch (error) {
    console.error('Error getting OSRM route:', error);
    return null;
  }
}

interface LocationData {
  lat: number;
  lon: number;
  words: string;
}

interface StatusMessage {
  message: string;
  type: "success" | "error";
}

// User location marker component
function UserLocationMarker({ location }: { location: LocationData | null }) {
  if (!location) return null;
  
  return (
    <MapMarker
      longitude={location.lon}
      latitude={location.lat}
      anchor="bottom"
    >
      <MarkerContent>
        <div className="relative">
          <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-green-600 px-2 py-1 rounded shadow-md text-xs font-semibold text-white whitespace-nowrap">
            Your Location: {location.words}
          </div>
          <div className="w-4 h-4 bg-green-600 rounded-full border-2 border-white shadow-lg animate-pulse"></div>
        </div>
      </MarkerContent>
    </MapMarker>
  );
}

// Route component
function RouteDisplay({ show, userLoc, targetLoc, osrmRoute }: { 
  show: boolean; 
  userLoc: LocationData | null; 
  targetLoc: LocationData | null;
  osrmRoute: [number, number][] | null;
}) {
  if (!show || !userLoc || !targetLoc) return null;
  
  // Use OSRM route if available, otherwise fallback to straight line
  const coordinates = osrmRoute || [
    [userLoc.lon, userLoc.lat],
    [targetLoc.lon, targetLoc.lat]
  ];
  
  return (
    <MapRoute
      id="route"
      coordinates={coordinates}
      color={osrmRoute ? "#22c55e" : "#3498db"}
      width={4}
      opacity={0.8}
    />
  );
}
function LocationMarker({ location, shouldFlyTo = false }: { location: LocationData | null; shouldFlyTo?: boolean }) {
  const mapContext = useMap();
  
  useEffect(() => {
    if (!mapContext?.map || !mapContext.isLoaded || !location || !shouldFlyTo) return;
    
    const map = mapContext.map;
    
    // Fly to the location with smooth animation
    map.flyTo({
      center: [location.lon, location.lat],
      zoom: 16,
      essential: true,
      duration: 2000
    });
  }, [mapContext, location, shouldFlyTo]);
  
  if (!location) return null;
  
  return (
    <MapMarker
      longitude={location.lon}
      latitude={location.lat}
      anchor="bottom"
    >
      <MarkerContent>
        <div className="relative">
          <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-white px-2 py-1 rounded shadow-md text-xs font-semibold text-gray-800 whitespace-nowrap">
            {location.words}
          </div>
          <div className="w-4 h-4 bg-blue-600 rounded-full border-2 border-white shadow-lg"></div>
        </div>
      </MarkerContent>
    </MapMarker>
  );
}

// Custom map style switcher component
function MapStyleSwitcher({ style }: { style: keyof typeof MAP_STYLES }) {
  const mapContext = useMap();
  
  useEffect(() => {
    if (!mapContext?.map || !mapContext.isLoaded) return;
    
    const map = mapContext.map;
    
    // Set the map style
    map.setStyle(MAP_STYLES[style]);
    
  }, [mapContext, style]);
  
  return null;
}
function GridOverlay({ visible, onGridClick, selectedGrid }: { visible: boolean; onGridClick: (lat: number, lon: number) => void; selectedGrid: {lat: number; lon: number} | null }) {
  const mapContext = useMap();
  
  useEffect(() => {
    if (!mapContext?.map || !mapContext.isLoaded || !visible) return;

    const map = mapContext.map;

    if (map.getLayer("grid-outline")) map.removeLayer("grid-outline");
    if (map.getLayer("grid-squares")) map.removeLayer("grid-squares");
    if (map.getLayer("grid-squares-hover")) map.removeLayer("grid-squares-hover");
    if (map.getLayer("grid-squares-selected")) map.removeLayer("grid-squares-selected");
    if (map.getSource("grid-squares-source")) map.removeSource("grid-squares-source");

    map.addSource("grid-squares-source", {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: [],
      },
    });

    map.addLayer({
      id: "grid-squares",
      type: "fill",
      source: "grid-squares-source",
      layout: {},
      paint: {
        "fill-color": "#2563eb",
        "fill-opacity": 0.12,
      },
      filter: ["!=", "isSelected", true],
    });

    map.addLayer({
      id: "grid-squares-selected",
      type: "fill",
      source: "grid-squares-source",
      layout: {},
      paint: {
        "fill-color": "#ef4444",
        "fill-opacity": 0.35,
      },
      filter: ["==", "isSelected", true],
    });

    map.addLayer({
      id: "grid-squares-hover",
      type: "fill",
      source: "grid-squares-source",
      layout: {},
      paint: {
        "fill-color": "#2563eb",
        "fill-opacity": 0.18,
      },
      filter: ["==", "hover", true],
    });

    map.addLayer({
      id: "grid-outline",
      type: "line",
      source: "grid-squares-source",
      layout: {},
      paint: {
        "line-color": "#2563eb",
        "line-width": 1.2,
        "line-opacity": 0.75,
      },
    });

    const handleGridClick = (e: any) => {
      if (!e.features || e.features.length === 0) return;
      const feature = e.features[0];
      const { centerLat, centerLng } = feature.properties;
      onGridClick(centerLat, centerLng);
    };

    const handleMouseMove = (e: any) => {
      const map = mapContext?.map;
      if (!map) return;
      if (e.features && e.features.length > 0) {
        map.getCanvas().style.cursor = "pointer";
        map.setFilter("grid-squares-hover", ["==", "id", e.features[0].properties.id]);
      } else {
        map.getCanvas().style.cursor = "";
        map.setFilter("grid-squares-hover", ["==", "hover", false]);
      }
    };

    const handleMouseLeave = () => {
      const map = mapContext?.map;
      if (!map) return;
      map.getCanvas().style.cursor = "";
      map.setFilter("grid-squares-hover", ["==", "hover", false]);
    };

    const updateGrid = async () => {
      const bounds = map.getBounds();
      const minLat = Math.max(bounds.getSouth(), ADDIS_BOUNDS.south);
      const maxLat = Math.min(bounds.getNorth(), ADDIS_BOUNDS.north);
      const minLng = Math.max(bounds.getWest(), ADDIS_BOUNDS.west);
      const maxLng = Math.min(bounds.getEast(), ADDIS_BOUNDS.east);

      const limit = map.getZoom() >= 16 ? 1400 : 900;
      if (map.getZoom() < 16) {
        const squaresSource = map.getSource("grid-squares-source");
        if (squaresSource) {
          (squaresSource as any).setData({
            type: "FeatureCollection",
            features: [],
          });
        }
        return;
      }
      const url = `${API_BASE}/grid?minLat=${minLat}&minLon=${minLng}&maxLat=${maxLat}&maxLon=${maxLng}&limit=${limit}`;

      try {
        const response = await fetch(url);
        const data = await response.json();
        if (data.error) return;

        const features = (data.features || []).map((feature: any) => {
          const isSelected =
            selectedGrid &&
            selectedGrid.lat === feature.properties.centerLat &&
            selectedGrid.lon === feature.properties.centerLng;
          return {
            ...feature,
            properties: {
              ...feature.properties,
              isSelected,
            },
          };
        });

        const squaresSource = map.getSource("grid-squares-source");
        if (squaresSource) {
          (squaresSource as any).setData({
            type: "FeatureCollection",
            features,
          });
        }
      } catch (error) {
        console.error("Failed to load grid:", error);
      }
    };

    map.on("click", "grid-squares", handleGridClick);
    map.on("mousemove", "grid-squares", handleMouseMove);
    map.on("mouseleave", "grid-squares", handleMouseLeave);
    map.on("moveend", updateGrid);
    map.on("zoomend", updateGrid);

    updateGrid();

    return () => {
      map.off("click", "grid-squares", handleGridClick);
      map.off("mousemove", "grid-squares", handleMouseMove);
      map.off("mouseleave", "grid-squares", handleMouseLeave);
      map.off("moveend", updateGrid);
      map.off("zoomend", updateGrid);
      if (map.getLayer("grid-outline")) map.removeLayer("grid-outline");
      if (map.getLayer("grid-squares")) map.removeLayer("grid-squares");
      if (map.getLayer("grid-squares-selected")) map.removeLayer("grid-squares-selected");
      if (map.getLayer("grid-squares-hover")) map.removeLayer("grid-squares-hover");
      if (map.getSource("grid-squares-source")) map.removeSource("grid-squares-source");
    };
  }, [mapContext, visible, onGridClick, selectedGrid]);
  
  return null;
}
function MapClickHandler({ onMapClick }: { onMapClick: (lng: number, lat: number) => void }) {
  const mapContext = useMap();
  
  useEffect(() => {
    if (!mapContext?.map || !mapContext.isLoaded) return;
    
    const handleClick = (e: any) => {
      const { lng, lat } = e.lngLat;
      onMapClick(lng, lat);
    };
    
    // Add click event listener to the map
    mapContext.map.on('click', handleClick);
    
    return () => {
      // Clean up event listener
      mapContext.map?.off('click', handleClick);
    };
  }, [mapContext, onMapClick]);
  
  return null;
}

export default function AddisMap() {
  const [currentLocation, setCurrentLocation] = useState<LocationData | null>(null);
  const [userLocation, setUserLocation] = useState<LocationData | null>(null);
  const [selectedGrid, setSelectedGrid] = useState<{lat: number; lon: number} | null>(null);
  const [searchWords, setSearchWords] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [statusMessage, setStatusMessage] = useState<StatusMessage | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>([38.7770, 9.0000]);
  const [mapZoom, setMapZoom] = useState(13);
  const [showRoute, setShowRoute] = useState(false);
  const [osrmRoute, setOsrmRoute] = useState<[number, number][] | null>(null);
  const [routeProfile, setRouteProfile] = useState<"driving" | "cycling" | "walking">("driving");
  const [mapStyle, setMapStyle] = useState<keyof typeof MAP_STYLES>("light");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [searchLanguage, setSearchLanguage] = useState<"amharic" | "english">("amharic");
  const searchPlaceholder =
    searchLanguage === "english"
      ? "Search 3-word address (e.g., river.green.safari)"
      : "Search 3-word address (e.g., ቅጠል.አልብወታዊ.ሹሌን)";

  // Cache for API responses
  const apiCache = useRef(new Map<string, { data: LocationData; timestamp: number }>());
  const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

  // Show status message
  const showStatus = useCallback((message: string, type: "success" | "error") => {
    setStatusMessage({ message, type });
    setTimeout(() => setStatusMessage(null), 3000);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // Get location from coordinates
  const getLocationFromCoords = useCallback(async (lat: number, lon: number) => {
    const cacheKey = `${lat.toFixed(7)},${lon.toFixed(7)}:${searchLanguage}`;
    
    // Check cache first
    if (apiCache.current.has(cacheKey)) {
      const cached = apiCache.current.get(cacheKey)!;
      if (Date.now() - cached.timestamp < CACHE_DURATION) {
        setCurrentLocation(cached.data);
        setSelectedGrid({ lat: cached.data.lat, lon: cached.data.lon });
        return;
      }
    }

    setIsLoading(true);
    
    try {
      const response = await fetch(
        `${API_BASE}/reverse?lat=${lat}&lon=${lon}&lang=${searchLanguage}`
      );
      const data = await response.json();
      
      if (data.error) {
        throw new Error(data.error);
      }

      const locationData: LocationData = {
        lat: data.lat,
        lon: data.lon,
        words: data.words,
      };

      // Cache the result
      apiCache.current.set(cacheKey, {
        data: locationData,
        timestamp: Date.now(),
      });

      setCurrentLocation(locationData);
      setSelectedGrid({ lat: locationData.lat, lon: locationData.lon });
      showStatus("Location found!", "success");
      
    } catch (error) {
      showStatus(`Error: ${error instanceof Error ? error.message : "Unknown error"}`, "error");
    } finally {
      setIsLoading(false);
    }
  }, [showStatus, searchLanguage]);

  // Search by words
  const searchByWords = useCallback(async () => {
    const words = searchWords.trim();
    
    if (!words) {
      showStatus("Please enter 3 words", "error");
      return;
    }

    setIsLoading(true);
    
    try {
      const cacheKey = `words:${words}:${searchLanguage}`;
      let data: LocationData | null = null;
      
      // Check cache first
      if (apiCache.current.has(cacheKey)) {
        const cached = apiCache.current.get(cacheKey)!;
        if (Date.now() - cached.timestamp < CACHE_DURATION) {
          data = cached.data;
        }
      }
      
      if (!data) {
        const response = await fetch(
          `${API_BASE}/forward?words=${encodeURIComponent(words)}&lang=${searchLanguage}`
        );
        const result = await response.json();
        
        if (result.error) {
          throw new Error(result.error);
        }
        
        data = {
          lat: result.lat,
          lon: result.lon,
          words: result.words,
        };
        
        // Cache the result
        apiCache.current.set(cacheKey, {
          data,
          timestamp: Date.now(),
        });
      }
      
      // Center map on location when searching (but not when clicking)
      setMapCenter([data.lon, data.lat]);
      setMapZoom(16);
      setCurrentLocation(data);
      setSelectedGrid({ lat: data.lat, lon: data.lon });
      showStatus("Location found!", "success");
      
    } catch (error) {
      showStatus(`Error: ${error instanceof Error ? error.message : "Unknown error"}`, "error");
    } finally {
      setIsLoading(false);
    }
  }, [searchWords, showStatus, searchLanguage]);

  // Get user's current location
  const getUserLocation = useCallback(async () => {
    if (!navigator.geolocation) {
      showStatus("Geolocation is not supported by your browser", "error");
      return;
    }

    // Check if we're on HTTPS (required for geolocation)
    if (location.protocol !== 'https:' && location.hostname !== 'localhost') {
      showStatus("Geolocation requires HTTPS. Please use https://localhost:3000 or deploy to HTTPS.", "error");
      return;
    }

    setIsLocating(true);
    
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        
        // Check if within Addis Ababa bounds
        if (latitude < ADDIS_BOUNDS.south || latitude > ADDIS_BOUNDS.north || 
            longitude < ADDIS_BOUNDS.west || longitude > ADDIS_BOUNDS.east) {
          showStatus("Your location is outside Addis Ababa coverage area", "error");
          setIsLocating(false);
          return;
        }
        
        // Get words for user's location
        try {
          const response = await fetch(
            `${API_BASE}/reverse?lat=${latitude}&lon=${longitude}&lang=${searchLanguage}`
          );
          const data = await response.json();
          
          if (data.error) {
            throw new Error(data.error);
          }

          const locationData: LocationData = {
            lat: data.lat,
            lon: data.lon,
            words: data.words,
          };

          setUserLocation(locationData);
          
          // Center map on user location
          setMapCenter([locationData.lon, locationData.lat]);
          setMapZoom(15);
          
          showStatus("Your location found!", "success");
          
        } catch (error) {
          showStatus(`Error getting location words: ${error instanceof Error ? error.message : "Unknown error"}`, "error");
        } finally {
          setIsLocating(false);
        }
      },
      (error) => {
        let errorMessage = "Error getting location";
        
        switch(error.code) {
          case error.PERMISSION_DENIED:
            errorMessage = "Location access denied. Please allow location access.";
            break;
          case error.POSITION_UNAVAILABLE:
            errorMessage = "Location information unavailable.";
            break;
          case error.TIMEOUT:
            errorMessage = "Location request timed out.";
            break;
          default:
            errorMessage = `Error getting location: ${error.message}`;
            break;
        }
        
        showStatus(errorMessage, "error");
        setIsLocating(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  }, [showStatus, searchLanguage]);

  // Set manual location (fallback for geolocation issues)
  const setManualLocation = useCallback((lat: number, lon: number) => {
    // Check if within Addis Ababa bounds
    if (lat < ADDIS_BOUNDS.south || lat > ADDIS_BOUNDS.north || 
        lon < ADDIS_BOUNDS.west || lon > ADDIS_BOUNDS.east) {
      showStatus("Location is outside Addis Ababa coverage area", "error");
      return;
    }
    
    // Get words for the location
    fetch(`${API_BASE}/reverse?lat=${lat}&lon=${lon}&lang=${searchLanguage}`)
      .then(response => response.json())
      .then(data => {
        if (data.error) {
          throw new Error(data.error);
        }

        const locationData: LocationData = {
          lat: data.lat,
          lon: data.lon,
          words: data.words,
        };

        setUserLocation(locationData);
        setMapCenter([locationData.lon, locationData.lat]);
        setMapZoom(15);
        showStatus("Manual location set!", "success");
      })
      .catch(error => {
        showStatus(`Error getting location words: ${error.message}`, "error");
      });
  }, [showStatus, searchLanguage]);

  // Toggle route between user location and searched location
  const toggleRoute = useCallback(async () => {
    if (!userLocation || !currentLocation) {
      showStatus("Need both your location and a searched location to show route", "error");
      return;
    }
    
    if (!showRoute) {
      // Get OSRM route
      showStatus("Calculating route...", "success");
      const route = await getOSRMRoute(
        [userLocation.lon, userLocation.lat],
        [currentLocation.lon, currentLocation.lat],
        routeProfile
      );
      
      if (route) {
        setOsrmRoute(route);
        showStatus("Route calculated successfully!", "success");
      } else {
        showStatus("Failed to calculate route", "error");
        return;
      }
    } else {
      setOsrmRoute(null);
    }
    
    setShowRoute(!showRoute);
  }, [userLocation, currentLocation, showRoute, showStatus, routeProfile]);

  // Copy to clipboard
  const copyToClipboard = useCallback(() => {
    if (!currentLocation) return;
    
    const text = `${currentLocation.words} - https://addis3words.example.com/forward?words=${encodeURIComponent(currentLocation.words)}`;
    
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        showStatus("Copied to clipboard!", "success");
      }).catch(() => {
        showStatus("Failed to copy", "error");
      });
    }
  }, [currentLocation, showStatus]);

  // Share functions
  const shareOnTwitter = useCallback(() => {
    if (!currentLocation) return;
    
    const text = `My location in Addis Ababa: ${currentLocation.words}`;
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=https://addis3words.example.com/forward?words=${encodeURIComponent(currentLocation.words)}`;
    window.open(url, "_blank");
  }, [currentLocation]);

  const shareOnWhatsApp = useCallback(() => {
    if (!currentLocation) return;
    
    const text = `My location in Addis Ababa: ${currentLocation.words} - https://addis3words.example.com/forward?words=${encodeURIComponent(currentLocation.words)}`;
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank");
  }, [currentLocation]);

  const shareViaEmail = useCallback(() => {
    if (!currentLocation) return;
    
    const subject = "My Addis 3 Words Location";
    const body = `My location in Addis Ababa is: ${currentLocation.words}\n\nCoordinates: ${currentLocation.lat.toFixed(6)}, ${currentLocation.lon.toFixed(6)}\n\nCheck it here: https://addis3words.example.com/forward?words=${encodeURIComponent(currentLocation.words)}`;
    const url = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = url;
  }, [currentLocation]);

  // Handle map click
  const handleMapClick = useCallback((lng: number, lat: number) => {
    if (lat < ADDIS_BOUNDS.south || lat > ADDIS_BOUNDS.north || 
        lng < ADDIS_BOUNDS.west || lng > ADDIS_BOUNDS.east) {
      showStatus("Location is outside Addis Ababa coverage area", "error");
      return;
    }
    
    getLocationFromCoords(lat, lng);
  }, [getLocationFromCoords, showStatus]);

  // Clean up old cache entries periodically
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      for (const [key, value] of apiCache.current.entries()) {
        if (now - value.timestamp > CACHE_DURATION) {
          apiCache.current.delete(key);
        }
      }
    }, CACHE_DURATION);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="relative w-full h-screen bg-gradient-to-br from-slate-50 via-slate-100 to-slate-200 dark:from-slate-950 dark:via-slate-900 dark:to-slate-800">
      {/* Map */}
      <Card className="absolute inset-0 rounded-none border-0 shadow-none">
        <AddisMapComponent
          center={mapCenter}
          zoom={mapZoom}
          theme={theme}
        >
          <MapStyleSwitcher style={mapStyle} />
          <MapClickHandler onMapClick={handleMapClick} />
          <GridOverlay visible={showGrid} onGridClick={(lat, lon) => {
            getLocationFromCoords(lat, lon);
          }} selectedGrid={selectedGrid} />
          <LocationMarker location={currentLocation} shouldFlyTo={false} />
          <UserLocationMarker location={userLocation} />
          <RouteDisplay 
            show={showRoute} 
            userLoc={userLocation} 
            targetLoc={currentLocation}
            osrmRoute={osrmRoute}
          />
          <MapControls 
            position="top-right"
            showZoom={true}
            showCompass={true}
          />
        </AddisMapComponent>
      </Card>

      {/* Control Panel */}
      <Card className="absolute top-4 left-4 w-96 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/70 dark:border-slate-700 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.45)]">
        <div className="p-6 space-y-4">
          {/* Header */}
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900 dark:text-slate-100">Addis 3 Words</h1>
          </div>

          {/* Search Section */}
          <div className="space-y-2">
            <Input
              placeholder={searchPlaceholder}
              value={searchWords}
              onChange={(e) => setSearchWords(e.target.value)}
              onKeyPress={(e) => e.key === "Enter" && searchByWords()}
              className="w-full"
            />
            <Button 
              onClick={searchByWords} 
              disabled={isLoading}
              className="w-full"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Searching...
                </>
              ) : (
                <>
                  <Search className="w-4 h-4 mr-2" />
                  Search Location
                </>
              )}
            </Button>
          </div>

          {/* Language Selector */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700 dark:text-slate-200">
              Words Language
            </label>
            <select
              value={searchLanguage}
              onChange={(e) => setSearchLanguage(e.target.value as "amharic" | "english")}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="amharic">Amharic</option>
              <option value="english">English</option>
            </select>
          </div>

          {/* Result Section */}
          {currentLocation && (
            <div className="space-y-3 p-4 bg-gray-50 dark:bg-slate-800/80 rounded-lg border border-blue-200 dark:border-slate-700">
              <div className="space-y-2">
                <div
                  className={cn(
                    "text-lg font-bold text-gray-900",
                    searchLanguage === "amharic" && "font-amharic"
                  )}
                >
                  {currentLocation.words}
                </div>
                <div className="text-sm text-gray-600 dark:text-slate-300 flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {currentLocation.lat.toFixed(6)}, {currentLocation.lon.toFixed(6)}
                </div>
              </div>
              
              <Separator />
              
              {/* Share Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" onClick={copyToClipboard}>
                  <Copy className="w-3 h-3 mr-1" />
                  Copy
                </Button>
                <Button variant="outline" size="sm" onClick={shareOnTwitter}>
                  <Twitter className="w-3 h-3 mr-1" />
                  Twitter
                </Button>
                <Button variant="outline" size="sm" onClick={shareOnWhatsApp}>
                  <MessageCircle className="w-3 h-3 mr-1" />
                  WhatsApp
                </Button>
                <Button variant="outline" size="sm" onClick={shareViaEmail}>
                  <Mail className="w-3 h-3 mr-1" />
                  Email
                </Button>
              </div>
            </div>
          )}

          {/* Location Controls */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Button 
                variant="outline" 
                size="sm" 
                onClick={getUserLocation}
                disabled={isLocating}
              >
                {isLocating ? (
                  <>
                    <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                    Locating...
                  </>
                ) : (
                  <>
                    <Navigation className="w-3 h-3 mr-1" />
                    My Location
                  </>
                )}
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setManualLocation(9.0000, 38.7770)}
              >
                <MapPin className="w-3 h-3 mr-1" />
                Demo Location
              </Button>
            </div>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={toggleRoute}
              disabled={!userLocation || !currentLocation}
              className="w-full"
            >
              <Route className="w-3 h-3 mr-1" />
              {showRoute ? 'Hide Route' : 'Show Route'}
            </Button>
          </div>

          {/* Route Mode Selector */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700 dark:text-slate-200 flex items-center gap-1">
              <Route className="w-3 h-3" />
              Route Mode
            </label>
            <select
              value={routeProfile}
              onChange={(e) => {
                setRouteProfile(e.target.value as "driving" | "cycling" | "walking");
                if (showRoute) {
                  setShowRoute(false);
                  setOsrmRoute(null);
                }
              }}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="driving">Drive</option>
              <option value="cycling">Bike</option>
              <option value="walking">Walk</option>
            </select>
          </div>

          {/* Theme Toggle */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700 dark:text-slate-200 flex items-center gap-1">
              {theme === "dark" ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
              Theme
            </label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={theme === "light" ? "default" : "outline"}
                size="sm"
                onClick={() => setTheme("light")}
              >
                Light
              </Button>
              <Button
                variant={theme === "dark" ? "default" : "outline"}
                size="sm"
                onClick={() => setTheme("dark")}
              >
                Night
              </Button>
            </div>
          </div>

          {/* Map Style Selector */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700 dark:text-slate-200 flex items-center gap-1">
              <Layers className="w-3 h-3" />
              Map Style
            </label>
            <select
              value={mapStyle}
              onChange={(e) => setMapStyle(e.target.value as keyof typeof MAP_STYLES)}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              {Object.entries(MAP_STYLE_NAMES).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {/* Grid Toggle */}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="grid-toggle"
              checked={showGrid}
              onChange={(e) => setShowGrid(e.target.checked)}
              className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
            />
            <label htmlFor="grid-toggle" className="text-sm text-gray-700 dark:text-slate-200 cursor-pointer flex items-center gap-1">
              <Grid3X3 className="w-3 h-3" />
              Show 3m grid
            </label>
          </div>
          <div className="text-xs text-gray-500 dark:text-slate-400">
            Grid lines appear at zoom level 16 or higher.
          </div>

          {/* Info Section */}
          <div className="text-xs text-gray-600 dark:text-slate-300 space-y-1 pt-2 border-t dark:border-slate-700">
            <div><strong>Coverage:</strong> Addis Ababa area</div>
            <div><strong>Precision:</strong> ±3 meters</div>
            <div><strong>Grid:</strong> 3m × 3m squares</div>
            <div><strong>Click:</strong> Any location to get words</div>
          </div>

          {/* Status Message */}
          {statusMessage && (
            <div className={cn(
              "text-xs p-2 rounded-md",
              statusMessage.type === "success" 
                ? "bg-green-100 text-green-800 border border-green-200" 
                : "bg-red-100 text-red-800 border border-red-200"
            )}>
              {statusMessage.message}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
