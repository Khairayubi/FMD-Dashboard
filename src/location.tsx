import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, LocateFixed, MapPin, MapPinOff, Maximize, Minus, Plus } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Report } from './reports'
import { formatCoords, place } from './reports'
import { CopyButton, Modal } from './ui'

function MapView({ coords, sample, large }: { coords: [number, number]; sample: boolean; large: boolean }) {
  const target = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const [failed, setFailed] = useState(false)
  const [level, setLevel] = useState(0)
  const [lat, lng] = coords
  const center: L.LatLngTuple = sample
    ? [420 + (lat - 37.7879) * 15500, 720 + (lng + 122.4075) * 12200]
    : coords
  const initial = sample ? 0 : 12
  const min = sample ? -0.5 : 2
  const max = sample ? 2 : 18
  useEffect(() => {
    const el = target.current!
    const view = L.map(el, {
      attributionControl: false,
      zoomControl: false,
      scrollWheelZoom: false,
      crs: sample ? L.CRS.Simple : L.CRS.EPSG3857,
      zoomSnap: sample ? 0.5 : 1,
      maxZoom: max,
      minZoom: min,
      maxBoundsViscosity: 1,
      dragging: large || !L.Browser.mobile,
      touchZoom: large,
    }).setView(center, initial)
    map.current = view
    setLevel(initial)
    if (sample) {
      const bounds = L.latLngBounds([0, 0], [840, 1440])
      L.imageOverlay('/san-francisco.svg', bounds).addTo(view)
      view.setMaxBounds(bounds)
    } else {
      L.control.attribution({ prefix: false, position: 'bottomleft' }).addTo(view)
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      })
      tiles.on('tileerror', () => setFailed(true))
      tiles.on('tileload', () => setFailed(false))
      tiles.addTo(view)
    }
    L.marker(center, {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: 'pin-wrapper',
        iconSize: [0, 0],
        html: '<span class="radius"></span><svg width="42" height="49" viewBox="0 0 42 49"><path d="M21 47C18 44 2 29 2 20a19 19 0 0 1 38 0c0 9-16 24-19 27Z" fill="#2862f5" stroke="#fff" stroke-width="2.4"/><circle cx="21" cy="20" r="7.4" fill="white"/></svg>',
      }),
    }).addTo(view)
    view.on('zoomend', () => setLevel(view.getZoom()))
    const size = new ResizeObserver(() => view.invalidateSize({ pan: false }))
    size.observe(el)
    return () => {
      size.disconnect()
      view.remove()
      map.current = null
    }
  }, [lat, lng, sample, large])

  return (
    <div className="map-view">
      <div
        className="map"
        ref={target}
        role="region"
        aria-label={sample ? 'Illustrative map of San Francisco' : 'Map of IP location'}
      />
      {failed && (
        <span className="map-error" role="status">
          Some map tiles are unavailable
        </span>
      )}
      <div className="map-controls">
        <button
          title="Zoom in"
          aria-label="Zoom in"
          disabled={level >= max}
          onClick={() => map.current?.zoomIn(sample ? 0.5 : 1)}
        >
          <Plus size={17} />
        </button>
        <button
          title="Zoom out"
          aria-label="Zoom out"
          disabled={level <= min}
          onClick={() => map.current?.zoomOut(sample ? 0.5 : 1)}
        >
          <Minus size={17} />
        </button>
      </div>
      <button
        title="Recenter map"
        aria-label="Recenter map"
        className="recenter"
        onClick={() => map.current?.setView(center, initial)}
      >
        <LocateFixed size={17} />
      </button>
      {sample && <span className="sample-map">Illustrative map</span>}
    </div>
  )
}

export function Location({ report }: { report: Report }) {
  const sample = report.id.startsWith('sample-')
  const [expanded, expand] = useState(false)
  const [load, setLoad] = useState(sample)
  const coords = report.coords
  const point = coords?.join(',')
  const url =
    'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(point ?? place(report))
  function content(large: boolean) {
    return (
      <>
        {!coords ? (
          <div className="map-empty">
            <MapPinOff size={30} />
            No coordinates in this report
          </div>
        ) : load ? (
          <MapView sample={sample} coords={coords} large={large} />
        ) : (
          <div className="map-empty">
            <MapPin size={30} />
            <button className="button" onClick={() => setLoad(true)}>
              Load map
            </button>
            <span>OpenStreetMap will receive requests for this area.</span>
          </div>
        )}
        <div className="location-footer">
          <div>
            <strong>{place(report) || (coords ? 'IP location' : 'Location unavailable')}</strong>
            {coords && (
              <div className="coordinates">
                {formatCoords(coords)}
                <CopyButton value={point!} label="coordinates" />
              </div>
            )}
          </div>
          {(coords || place(report)) && (
            <a className="text-link" href={url} rel="noopener noreferrer" target="_blank">
              Open in Maps <ArrowUpRight size={16} />
            </a>
          )}
        </div>
      </>
    )
  }
  return (
    <section className="card location">
      <div className="card-top">
        <h2>
          <MapPin />
          Last known location
        </h2>
        <div className="card-tools">
          <span className="approx" title="Approximate location from the reported public IP address">
            IP-based
          </span>
          {coords && (
            <button
              aria-label="Expand map"
              title="Expand map"
              className="icon-button"
              onClick={() => expand(true)}
            >
              <Maximize size={17} />
            </button>
          )}
        </div>
      </div>
      {content(false)}
      {expanded && (
        <Modal wide title="Approximate IP location" close={() => expand(false)}>
          {content(true)}
        </Modal>
      )}
    </section>
  )
}
