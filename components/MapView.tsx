"use client";
import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
type Place = { id: string; name: string; latitude: number | null; longitude: number | null; address?: string | null; district?: string | null; marker_icon?: string | null; location_categories?: { color?: string | null; name?: string | null } | null };
type Route = GeoJSON.LineString | null;
type OrganizationMapLink = { location_id: string; location_role: string; organizations?: { name: string; abbreviation: string | null; organization_types?: { name: string } | null } | null };
const roleLabel: Record<string, string> = { headquarters: "Siedziba", branch: "Oddział", meeting_place: "Miejsce spotkań", other: "Powiązana lokalizacja" };
export default function MapView({ locations, organizationLinks, selectedId, route, onSelect, placing, onMapClick }: { locations: Place[]; organizationLinks: OrganizationMapLink[]; selectedId: string | null; route: Route; onSelect: (p: Place) => void; placing: boolean; onMapClick: (latitude: number, longitude: number) => void }) {
  const host = useRef<HTMLDivElement>(null), map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]), select = useRef(onSelect), didInitialFit = useRef(false);
  const [mapError, setMapError] = useState("");
  useEffect(() => { select.current = onSelect; }, [onSelect]);
  useEffect(() => {
    if (!host.current || map.current) return;
    setMapError("");
    const mapStyle = "https://tiles.openfreemap.org/styles/dark";
    const m = new maplibregl.Map({ container: host.current, style: mapStyle, center: [21.0122, 52.2297], zoom: 11, attributionControl: { compact: true } });
    m.on("error", (event) => {
      const message = event.error?.message || "Nie udało się pobrać danych mapy.";
      console.error("MapLibre error:", event.error || event);
      if (message.toLowerCase().includes("tile") || message.toLowerCase().includes("source")) setMapError("Nie udało się pobrać kafelków mapy. Sprawdź połączenie i odśwież stronę.");
    });
    m.once("load", () => {
      setMapError("");
      // Improve label contrast while preserving the selected basemap.
      for (const layer of m.getStyle().layers) {
        if (layer.type !== "symbol" || !("text-field" in (layer.layout || {}))) continue;
        try {
          m.setPaintProperty(layer.id, "text-color", "#D8D4CC");
          m.setPaintProperty(layer.id, "text-halo-color", "#17191D");
          m.setPaintProperty(layer.id, "text-halo-width", 1.15);
          m.setPaintProperty(layer.id, "text-opacity", 1);
        } catch (error) {
          console.warn("Nie udało się poprawić kontrastu etykiety mapy:", layer.id, error);
        }
      }
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }), "bottom-right");
    map.current = m;
    return () => { markers.current.forEach(x => x.remove()); m.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    const m = map.current; if (!m) return;
    const handleClick = (event: maplibregl.MapMouseEvent) => { if (placing) onMapClick(event.lngLat.lat, event.lngLat.lng); };
    m.getCanvas().style.cursor = placing ? "crosshair" : "";
    if (placing) m.on("click", handleClick);
    return () => { m.off("click", handleClick); m.getCanvas().style.cursor = ""; };
  }, [placing, onMapClick]);
  useEffect(() => {
    const m = map.current; if (!m) return;
    markers.current.forEach(x => x.remove()); markers.current = [];
    const bounds = new maplibregl.LngLatBounds(); let count = 0;
    locations.forEach(p => {
      if (typeof p.latitude !== "number" || typeof p.longitude !== "number") return;
      const el = document.createElement("button");
      el.type = "button";
      const linkedOrganizations = organizationLinks.filter(link => link.location_id === p.id && link.organizations);
      el.className = "map-marker" + (p.marker_icon === "pentacle" ? " map-marker-icon-pentacle" : "") + (linkedOrganizations.length ? " has-organization" : "") + (p.id === selectedId ? " selected" : "");
      el.style.setProperty("--marker-color", p.location_categories?.color || "#8b8b8b");
      if (linkedOrganizations.length) {
        const badge = document.createElement("span");
        badge.className = "map-marker-org-badge";
        badge.textContent = linkedOrganizations.length > 9 ? "9+" : String(linkedOrganizations.length);
        badge.setAttribute("aria-hidden", "true");
        el.appendChild(badge);
      }
      if (p.marker_icon) {
        const icon = document.createElement("img");
        icon.src = "/markers/" + p.marker_icon + ".svg";
        icon.alt = "";
        icon.setAttribute("aria-hidden", "true");
        el.appendChild(icon);
      } else {
        const fallback = document.createElement("span");
        fallback.className = "map-marker-fallback";
        fallback.textContent = "⌖";
        fallback.setAttribute("aria-hidden", "true");
        el.appendChild(fallback);
      }
      el.title = p.name; el.setAttribute("aria-label", "Otwórz lokalizację: " + p.name);
      const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([p.longitude, p.latitude])
        .setPopup(new maplibregl.Popup({ offset: 18 }).setText([
          p.name, p.district, p.address,
          ...linkedOrganizations.map(link => "◈ " + (link.organizations?.name || "Organizacja") + " — " + (roleLabel[link.location_role] || link.location_role))
        ].filter(Boolean).join("\\n"))).addTo(m);
      el.addEventListener("click", () => select.current(p));
      markers.current.push(marker); bounds.extend([p.longitude, p.latitude]); count++;
    });
    if (count && !didInitialFit.current) { m.fitBounds(bounds, { padding: 75, maxZoom: 13, duration: 450 }); didInitialFit.current = true; }
  }, [locations, organizationLinks, selectedId]);
  useEffect(() => {
    const m = map.current; if (!m) return;
    const apply = () => {
      const existing = m.getSource("planned-route") as maplibregl.GeoJSONSource | undefined;
      if (!route) { if (m.getLayer("planned-route-line")) m.removeLayer("planned-route-line"); if (m.getSource("planned-route")) m.removeSource("planned-route"); return; }
      const data: GeoJSON.Feature<GeoJSON.LineString> = { type: "Feature", properties: {}, geometry: route };
      if (existing) existing.setData(data);
      else {
        m.addSource("planned-route", { type: "geojson", data });
        m.addLayer({ id: "planned-route-line", type: "line", source: "planned-route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#913E46", "line-width": 3, "line-opacity": 0.92 } });
      }
      const bounds = new maplibregl.LngLatBounds(); route.coordinates.forEach(c => bounds.extend([c[0], c[1]]));
      m.fitBounds(bounds, { padding: 90, maxZoom: 14, duration: 600 });
    };
    if (m.isStyleLoaded()) apply(); else m.once("load", apply);
  }, [route]);
  return <div className="map-wrap"><div ref={host} className="map-canvas" />{mapError && <div className="map-error" role="status">{mapError}</div>}<div className="map-legend"><span><i /> LOKALIZACJE</span><span><i className="organization-key">◈</i> ORGANIZACJE</span><span><i className="route-key" /> TRASA</span></div><div className="map-credit">MAPA WSPÓŁCZESNA · DANE GEOGRAFICZNE NIE ODWZOROWUJĄ STANU Z 1997 R.</div></div>;
}
