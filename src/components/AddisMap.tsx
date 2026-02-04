"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import * as MapComponents from "@/components/ui/map";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Copy, Twitter, MessageCircle, Mail, Search, Loader2, MapPin, Grid3X3, Navigation, Route, Layers } from "lucide-react";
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
  dark: "Dark", 
  streets: "Streets",
  minimal: "Minimal",
  voyager: "Voyager",
  osm: "OpenStreetMap"
};

// Grid size in degrees (approximately 3 meters)
const GRID_SIZE_DEGREES = 0.000027;

// Snap coordinates to nearest 3x3 meter grid
function snapToGrid(lat: number, lon: number): { lat: number; lon: number } {
  const latGrid = Math.round(lat / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
  const lonGrid = Math.round(lon / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
  return { lat: latGrid, lon: lonGrid };
}

// Get OSRM route between two points
async function getOSRMRoute(start: [number, number], end: [number, number]) {
  try {
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${start[0]},${start[1]};${end[0]},${end[1]}?overview=full&geometries=geojson`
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
function SelectedGridSquare({ grid }: { grid: {lat: number; lon: number} | null }) {
  const mapContext = useMap();
  
  useEffect(() => {
    if (!mapContext?.map || !mapContext.isLoaded || !grid) return;
    
    const map = mapContext.map;
    
    // Remove existing selection layer if any
    if (map.getLayer('selected-grid')) {
      map.removeLayer('selected-grid');
    }
    if (map.getLayer('selected-grid-border')) {
      map.removeLayer('selected-grid-border');
    }
    if (map.getSource('selected-grid-source')) {
      map.removeSource('selected-grid-source');
    }
    
    if (!grid) return;
    
    // Create a square polygon for the selected grid
    // The grid point should be the center of the square
    const halfSize = GRID_SIZE_DEGREES / 2;
    const square = [
      [grid.lon - halfSize, grid.lat - halfSize],
      [grid.lon + halfSize, grid.lat - halfSize],
      [grid.lon + halfSize, grid.lat + halfSize],
      [grid.lon - halfSize, grid.lat + halfSize],
      [grid.lon - halfSize, grid.lat - halfSize]
    ];
    
    // Debug logging
    console.log('Selected grid:', grid);
    console.log('Grid square boundaries:', square);
    
    // Add selection source and layer
    map.addSource('selected-grid-source', {
      type: 'geojson',
      data: {
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [square]
        },
        properties: {}
      }
    });
    
    map.addLayer({
      id: 'selected-grid',
      type: 'fill',
      source: 'selected-grid-source',
      layout: {},
      paint: {
        'fill-color': '#ef4444',
        'fill-opacity': 0.3
      }
    });
    
    // Add border to selected grid square
    map.addLayer({
      id: 'selected-grid-border',
      type: 'line',
      source: 'selected-grid-source',
      layout: {},
      paint: {
        'line-color': '#dc2626',
        'line-width': 2,
        'line-opacity': 1
      }
    });
    
    return () => {
      if (map.getLayer('selected-grid')) {
        map.removeLayer('selected-grid');
      }
      if (map.getLayer('selected-grid-border')) {
        map.removeLayer('selected-grid-border');
      }
      if (map.getSource('selected-grid-source')) {
        map.removeSource('selected-grid-source');
      }
    };
  }, [mapContext, grid]);
  
  return null;
}

function GridOverlay({ visible, onGridClick, selectedGrid }: { visible: boolean; onGridClick: (lat: number, lon: number) => void; selectedGrid: {lat: number; lon: number} | null }) {
  const mapContext = useMap();
  
  useEffect(() => {
    if (!mapContext?.map || !mapContext.isLoaded || !visible) return;
    
    const map = mapContext.map;
    
    // Remove existing grid layers if any
    if (map.getLayer('grid-lines')) {
      map.removeLayer('grid-lines');
    }
    if (map.getLayer('grid-squares')) {
      map.removeLayer('grid-squares');
    }
    if (map.getLayer('grid-squares-hover')) {
      map.removeLayer('grid-squares-hover');
    }
    if (map.getLayer('grid-squares-selected')) {
      map.removeLayer('grid-squares-selected');
    }
    if (map.getSource('grid-source')) {
      map.removeSource('grid-source');
    }
    if (map.getSource('grid-squares-source')) {
      map.removeSource('grid-squares-source');
    }
    
    if (!visible) return;
    
    // Get current map bounds
    const bounds = map.getBounds();
    
    // Calculate grid boundaries within Addis Ababa
    const minLat = Math.max(bounds.getSouth(), ADDIS_BOUNDS.south);
    const maxLat = Math.min(bounds.getNorth(), ADDIS_BOUNDS.north);
    const minLng = Math.max(bounds.getWest(), ADDIS_BOUNDS.west);
    const maxLng = Math.min(bounds.getEast(), ADDIS_BOUNDS.east);
    
    // Generate grid lines - align with the same grid as snapToGrid
    const gridLines: number[][][] = [];
    
    // Use the same grid boundaries as the selection system
    // Generate grid lines at all possible grid boundaries using Math.round() like snapToGrid
    const gridLatMin = Math.round(ADDIS_BOUNDS.south / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
    const gridLatMax = Math.round(ADDIS_BOUNDS.north / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
    const gridLngMin = Math.round(ADDIS_BOUNDS.west / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
    const gridLngMax = Math.round(ADDIS_BOUNDS.east / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
    
    console.log('Grid boundaries:', { gridLatMin, gridLatMax, gridLngMin, gridLngMax });
    console.log('Visible bounds:', { minLat, maxLat, minLng, maxLng });
    
    // Vertical lines - at every grid boundary
    for (let lng = gridLngMin; lng <= gridLngMax; lng += GRID_SIZE_DEGREES) {
      if (lng >= minLng && lng <= maxLng) {
        gridLines.push([
          [lng, minLat],
          [lng, maxLat]
        ]);
      }
    }
    
    // Horizontal lines - at every grid boundary
    for (let lat = gridLatMin; lat <= gridLatMax; lat += GRID_SIZE_DEGREES) {
      if (lat >= minLat && lat <= maxLat) {
        gridLines.push([
          [minLng, lat],
          [maxLng, lat]
        ]);
      }
    }
    
    // Generate clickable grid squares (limited to visible area for performance)
    const gridSquares: any[] = [];
    
    // Limit to visible grid squares for performance
    const maxSquares = 1000; // Performance limit
    let squareCount = 0;
    
    // Calculate visible grid boundaries that match the visible grid lines
    // Start from the first visible grid line intersection
    const visibleGridLatStart = Math.round(minLat / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
    const visibleGridLatEnd = Math.round(maxLat / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
    const visibleGridLngStart = Math.round(minLng / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
    const visibleGridLngEnd = Math.round(maxLng / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
    
    // Create squares that align with visible grid lines
    for (let lat = visibleGridLatStart; lat <= visibleGridLatEnd; lat += GRID_SIZE_DEGREES) {
      for (let lng = visibleGridLngStart; lng <= visibleGridLngEnd; lng += GRID_SIZE_DEGREES) {
        if (squareCount >= maxSquares) break;
        
        // Create square that aligns perfectly with grid lines
        const square = [
          [lng, lat],                    // Bottom-left corner (grid line intersection)
          [lng + GRID_SIZE_DEGREES, lat], // Bottom-right corner
          [lng + GRID_SIZE_DEGREES, lat + GRID_SIZE_DEGREES], // Top-right corner
          [lng, lat + GRID_SIZE_DEGREES], // Top-left corner
          [lng, lat]                     // Close the polygon
        ];
        
        // Calculate center using the same logic as snapToGrid
        const centerLat = Math.round((lat + GRID_SIZE_DEGREES/2) / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
        const centerLng = Math.round((lng + GRID_SIZE_DEGREES/2) / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
        
        // Check if this square is selected using exact grid coordinate matching
        const isSelected = selectedGrid && 
          selectedGrid.lat === centerLat && 
          selectedGrid.lon === centerLng;
        
        gridSquares.push({
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [square]
          },
          properties: {
            centerLat,
            centerLng,
            id: `grid-${squareCount}`,
            isSelected: isSelected
          }
        });
        
        squareCount++;
      }
      if (squareCount >= maxSquares) break;
    }
    
    // Add grid lines source and layer
    map.addSource('grid-source', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: gridLines.map(line => ({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: line
          },
          properties: {}
        }))
      }
    });
    
    map.addLayer({
      id: 'grid-lines',
      type: 'line',
      source: 'grid-source',
      layout: {},
      paint: {
        'line-color': '#3498db',
        'line-width': 1,
        'line-opacity': 0.8
      }
    });
    
    // Add clickable grid squares source and layer
    map.addSource('grid-squares-source', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: gridSquares
      }
    });
    
    // Base grid squares layer (unselected)
    map.addLayer({
      id: 'grid-squares',
      type: 'fill',
      source: 'grid-squares-source',
      layout: {},
      paint: {
        'fill-color': '#3498db',
        'fill-opacity': 0.05 // Very subtle fill
      },
      filter: ['!=', 'isSelected', true]
    });
    
    // Selected grid square layer (darker and more prominent)
    map.addLayer({
      id: 'grid-squares-selected',
      type: 'fill',
      source: 'grid-squares-source',
      layout: {},
      paint: {
        'fill-color': '#e74c3c', // Red color for selection
        'fill-opacity': 0.4 // More prominent selection
      },
      filter: ['==', 'isSelected', true]
    });
    
    // Add hover effect for grid squares
    map.addLayer({
      id: 'grid-squares-hover',
      type: 'fill',
      source: 'grid-squares-source',
      layout: {},
      paint: {
        'fill-color': '#3498db',
        'fill-opacity': 0.2 // More visible on hover
      },
      filter: ['==', 'hover', true]
    });
    
    // Handle click events on grid squares
    const handleGridClick = (e: any) => {
      if (e.features && e.features.length > 0) {
        const feature = e.features[0];
        const { centerLat, centerLng } = feature.properties;
        console.log('Grid square clicked:', { centerLat, centerLng });
        onGridClick(centerLat, centerLng);
      }
    };
    
    // Handle hover events
    const handleMouseMove = (e: any) => {
      const map = mapContext?.map;
      if (e.features && e.features.length > 0 && map) {
        // Remove pointer cursor - use default cursor for grid selection
        map.getCanvas().style.cursor = 'default';
        // Set hover state
        map.setFilter('grid-squares-hover', ['==', 'id', e.features[0].properties.id]);
      } else if (map) {
        map.getCanvas().style.cursor = '';
        // Clear hover state
        map.setFilter('grid-squares-hover', ['==', 'hover', false]);
      }
    };
    
    // Handle mouse leave
    const handleMouseLeave = () => {
      const map = mapContext?.map;
      if (map) {
        map.getCanvas().style.cursor = '';
        map.setFilter('grid-squares-hover', ['==', 'hover', false]);
      }
    };
    
    map.on('click', 'grid-squares', handleGridClick);
    map.on('mousemove', 'grid-squares', handleMouseMove);
    map.on('mouseleave', 'grid-squares', handleMouseLeave);
    
    // Update grid on map move/zoom
    const updateGrid = () => {
      const newBounds = map.getBounds();
      const newMinLat = Math.max(newBounds.getSouth(), ADDIS_BOUNDS.south);
      const newMaxLat = Math.min(newBounds.getNorth(), ADDIS_BOUNDS.north);
      const newMinLng = Math.max(newBounds.getWest(), ADDIS_BOUNDS.west);
      const newMaxLng = Math.min(newBounds.getEast(), ADDIS_BOUNDS.east);
      
      const newGridLines: number[][][] = [];
      
      // Use the same grid boundaries as the selection system
      // Generate grid lines at all possible grid boundaries using Math.round() like snapToGrid
      const gridLatMin = Math.round(ADDIS_BOUNDS.south / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
      const gridLatMax = Math.round(ADDIS_BOUNDS.north / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
      const gridLngMin = Math.round(ADDIS_BOUNDS.west / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
      const gridLngMax = Math.round(ADDIS_BOUNDS.east / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
      
      // Vertical lines - at every grid boundary
      for (let lng = gridLngMin; lng <= gridLngMax; lng += GRID_SIZE_DEGREES) {
        if (lng >= newMinLng && lng <= newMaxLng) {
          newGridLines.push([
            [lng, newMinLat],
            [lng, newMaxLng]
          ]);
        }
      }
      
      // Horizontal lines - at every grid boundary
      for (let lat = gridLatMin; lat <= gridLatMax; lat += GRID_SIZE_DEGREES) {
        if (lat >= newMinLat && lat <= newMaxLat) {
          newGridLines.push([
            [newMinLng, lat],
            [newMaxLng, lat]
          ]);
        }
      }
      
      // Update the source data
      const source = map.getSource('grid-source');
      if (source) {
        (source as any).setData({
          type: 'FeatureCollection',
          features: newGridLines.map(line => ({
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: line
            },
            properties: {}
          }))
        });
      }
      
      // Update grid squares with performance limit
      const newGridSquares: any[] = [];
      let squareCount = 0;
      
      // Calculate visible grid boundaries that match the visible grid lines
      const visibleGridLatStart = Math.round(newMinLat / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
      const visibleGridLatEnd = Math.round(newMaxLat / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
      const visibleGridLngStart = Math.round(newMinLng / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
      const visibleGridLngEnd = Math.round(newMaxLng / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
      
      // Create squares that align with visible grid lines
      for (let lat = visibleGridLatStart; lat <= visibleGridLatEnd; lat += GRID_SIZE_DEGREES) {
        for (let lng = visibleGridLngStart; lng <= visibleGridLngEnd; lng += GRID_SIZE_DEGREES) {
          if (squareCount >= maxSquares) break;
          
          const square = [
            [lng, lat],
            [lng + GRID_SIZE_DEGREES, lat],
            [lng + GRID_SIZE_DEGREES, lat + GRID_SIZE_DEGREES],
            [lng, lat + GRID_SIZE_DEGREES],
            [lng, lat]
          ];
          
          const centerLat = Math.round((lat + GRID_SIZE_DEGREES/2) / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
          const centerLng = Math.round((lng + GRID_SIZE_DEGREES/2) / GRID_SIZE_DEGREES) * GRID_SIZE_DEGREES;
          
          // Check if this square is selected using exact grid coordinate matching
          const isSelected = selectedGrid && 
            selectedGrid.lat === centerLat && 
            selectedGrid.lon === centerLng;
          
          newGridSquares.push({
            type: 'Feature',
            geometry: {
              type: 'Polygon',
              coordinates: [square]
            },
            properties: {
              centerLat,
              centerLng,
              id: `grid-${squareCount}`,
              isSelected: isSelected
            }
          });
          
          squareCount++;
        }
        if (squareCount >= maxSquares) break;
      }
      
      const squaresSource = map.getSource('grid-squares-source');
      if (squaresSource) {
        (squaresSource as any).setData({
          type: 'FeatureCollection',
          features: newGridSquares
        });
      }
    };
    
    // Add event listeners for map movements
    map.on('moveend', updateGrid);
    map.on('zoomend', updateGrid);
    
    // Cleanup
    return () => {
      map.off('click', 'grid-squares', handleGridClick);
      map.off('mousemove', 'grid-squares', handleMouseMove);
      map.off('mouseleave', 'grid-squares', handleMouseLeave);
      map.off('moveend', updateGrid);
      map.off('zoomend', updateGrid);
      if (map.getLayer('grid-lines')) {
        map.removeLayer('grid-lines');
      }
      if (map.getLayer('grid-squares')) {
        map.removeLayer('grid-squares');
      }
      if (map.getLayer('grid-squares-selected')) {
        map.removeLayer('grid-squares-selected');
      }
      if (map.getLayer('grid-squares-hover')) {
        map.removeLayer('grid-squares-hover');
      }
      if (map.getSource('grid-source')) {
        map.removeSource('grid-source');
      }
      if (map.getSource('grid-squares-source')) {
        map.removeSource('grid-squares-source');
      }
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
  const [mapStyle, setMapStyle] = useState<keyof typeof MAP_STYLES>("light");

  // Cache for API responses
  const apiCache = useRef(new Map<string, { data: LocationData; timestamp: number }>());
  const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

  // Show status message
  const showStatus = useCallback((message: string, type: "success" | "error") => {
    setStatusMessage({ message, type });
    setTimeout(() => setStatusMessage(null), 3000);
  }, []);

  // Get location from coordinates
  const getLocationFromCoords = useCallback(async (lat: number, lon: number) => {
    const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;
    
    // Check cache first
    if (apiCache.current.has(cacheKey)) {
      const cached = apiCache.current.get(cacheKey)!;
      if (Date.now() - cached.timestamp < CACHE_DURATION) {
        setCurrentLocation(cached.data);
        return;
      }
    }

    setIsLoading(true);
    
    try {
      const response = await fetch(`http://localhost:8080/reverse?lat=${lat}&lon=${lon}`);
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
      showStatus("Location found!", "success");
      
    } catch (error) {
      showStatus(`Error: ${error instanceof Error ? error.message : "Unknown error"}`, "error");
    } finally {
      setIsLoading(false);
    }
  }, [showStatus]);

  // Search by words
  const searchByWords = useCallback(async () => {
    const words = searchWords.trim();
    
    if (!words) {
      showStatus("Please enter 3 Amharic words", "error");
      return;
    }

    setIsLoading(true);
    
    try {
      const cacheKey = `words:${words}`;
      let data: LocationData | null = null;
      
      // Check cache first
      if (apiCache.current.has(cacheKey)) {
        const cached = apiCache.current.get(cacheKey)!;
        if (Date.now() - cached.timestamp < CACHE_DURATION) {
          data = cached.data;
        }
      }
      
      if (!data) {
        const response = await fetch(`http://localhost:8080/forward?words=${encodeURIComponent(words)}`);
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
      showStatus("Location found!", "success");
      
    } catch (error) {
      showStatus(`Error: ${error instanceof Error ? error.message : "Unknown error"}`, "error");
    } finally {
      setIsLoading(false);
    }
  }, [searchWords, showStatus]);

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
          const response = await fetch(`http://localhost:8080/reverse?lat=${latitude}&lon=${longitude}`);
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
          setMapCenter([longitude, latitude]);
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
  }, [showStatus]);

  // Set manual location (fallback for geolocation issues)
  const setManualLocation = useCallback((lat: number, lon: number) => {
    // Check if within Addis Ababa bounds
    if (lat < ADDIS_BOUNDS.south || lat > ADDIS_BOUNDS.north || 
        lon < ADDIS_BOUNDS.west || lon > ADDIS_BOUNDS.east) {
      showStatus("Location is outside Addis Ababa coverage area", "error");
      return;
    }
    
    // Get words for the location
    fetch(`http://localhost:8080/reverse?lat=${lat}&lon=${lon}`)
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
        setMapCenter([lon, lat]);
        setMapZoom(15);
        showStatus("Manual location set!", "success");
      })
      .catch(error => {
        showStatus(`Error getting location words: ${error.message}`, "error");
      });
  }, [showStatus]);

  // Toggle route between user location and searched location
  const toggleRoute = useCallback(async () => {
    if (!userLocation || !currentLocation) {
      showStatus("Need both your location and a searched location to show route", "error");
      return;
    }
    
    if (!showRoute) {
      // Get OSRM route
      showStatus("Calculating route...", "success");
      const route = await getOSRMRoute([userLocation.lon, userLocation.lat], [currentLocation.lon, currentLocation.lat]);
      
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
  }, [userLocation, currentLocation, showRoute, showStatus]);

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
    // Snap to nearest 3x3 meter grid
    const snapped = snapToGrid(lat, lng);
    
    // Check if within Addis Ababa bounds
    if (snapped.lat < ADDIS_BOUNDS.south || snapped.lat > ADDIS_BOUNDS.north || 
        snapped.lon < ADDIS_BOUNDS.west || snapped.lon > ADDIS_BOUNDS.east) {
      showStatus("Location is outside Addis Ababa coverage area", "error");
      return;
    }
    
    // Select the grid square (don't move the map)
    setSelectedGrid(snapped);
    
    // Get location data for the selected grid
    getLocationFromCoords(snapped.lat, snapped.lon);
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
    <div className="relative w-full h-screen bg-gray-50">
      {/* Map */}
      <Card className="absolute inset-0 rounded-none border-0 shadow-none">
        <AddisMapComponent
          center={mapCenter}
          zoom={mapZoom}
        >
          <MapStyleSwitcher style={mapStyle} />
          <MapClickHandler onMapClick={handleMapClick} />
          <GridOverlay visible={showGrid} onGridClick={(lat, lon) => {
            const snappedGrid = snapToGrid(lat, lon);
            setSelectedGrid(snappedGrid);
            console.log('Grid square selected:', snappedGrid);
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
      <Card className="absolute top-4 left-4 w-96 bg-white/95 backdrop-blur-sm shadow-lg">
        <div className="p-6 space-y-4">
          {/* Header */}
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">🇪🇹 Addis 3 Words</h1>
          </div>

          {/* Search Section */}
          <div className="space-y-2">
            <Input
              placeholder="Enter 3 Amharic words (e.g., ቅጠል.አልብወታዊ.ሹሌን)"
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

          {/* Result Section */}
          {currentLocation && (
            <div className="space-y-3 p-4 bg-gray-50 rounded-lg border border-blue-200">
              <div className="space-y-2">
                <div className="text-lg font-bold text-gray-900 font-[Noto+Sans+Ethiopic]">
                  {currentLocation.words}
                </div>
                <div className="text-sm text-gray-600 flex items-center gap-1">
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

          {/* Map Style Selector */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700 flex items-center gap-1">
              <Layers className="w-3 h-3" />
              Map Style
            </label>
            <select
              value={mapStyle}
              onChange={(e) => setMapStyle(e.target.value as keyof typeof MAP_STYLES)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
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
            <label htmlFor="grid-toggle" className="text-sm text-gray-700 cursor-pointer flex items-center gap-1">
              <Grid3X3 className="w-3 h-3" />
              Show 3m grid
            </label>
          </div>

          {/* Info Section */}
          <div className="text-xs text-gray-600 space-y-1 pt-2 border-t">
            <div><strong>📍 Coverage:</strong> Addis Ababa area</div>
            <div><strong>📏 Precision:</strong> ±3 meters</div>
            <div><strong>🔢 Grid:</strong> 3m × 3m squares</div>
            <div><strong>🎯 Click:</strong> Any location to get words</div>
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
