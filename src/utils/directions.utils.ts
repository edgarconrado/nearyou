// utils/directions.utils.ts
//
// Guía 4 de App Store: si la app ofrece direcciones, el usuario debe poder
// elegir Apple Maps. Antes se abría Google Maps directo, lo que obligaba a
// depender de una app de terceros.
//
// En iOS se muestra un selector; en Android va directo a Google Maps, que es
// el mapa del sistema.

import { ActionSheetIOS, Alert, Linking, Platform } from 'react-native';

type Coordinates = { latitude: number; longitude: number };

function googleMapsUrl({ latitude, longitude }: Coordinates, label?: string) {
  const query = label
    ? `${latitude},${longitude}(${encodeURIComponent(label)})`
    : `${latitude},${longitude}`;
  return `https://maps.google.com/?q=${query}`;
}

function appleMapsUrl({ latitude, longitude }: Coordinates, label?: string) {
  const name = label ? `&q=${encodeURIComponent(label)}` : '';
  return `http://maps.apple.com/?ll=${latitude},${longitude}${name}&dirflg=d`;
}

async function open(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('No pudimos abrir el mapa', 'Inténtalo de nuevo.');
  }
}

/**
 * Abre las direcciones hacia un punto.
 *
 * En iOS pregunta entre Apple Maps y Google Maps (esta última solo si está
 * instalada). En Android abre Google Maps.
 */
export async function openDirections(coordinates: Coordinates, label?: string) {
  const { latitude, longitude } = coordinates;
  if (!latitude || !longitude) {
    Alert.alert('Ubicación no disponible', 'Este lugar no tiene coordenadas registradas.');
    return;
  }

  if (Platform.OS !== 'ios') {
    await open(googleMapsUrl(coordinates, label));
    return;
  }

  // ¿Está Google Maps instalada? Si no, no tiene sentido ofrecerla.
  let hasGoogleMaps = false;
  try {
    hasGoogleMaps = await Linking.canOpenURL('comgooglemaps://');
  } catch {
    hasGoogleMaps = false;
  }

  if (!hasGoogleMaps) {
    await open(appleMapsUrl(coordinates, label));
    return;
  }

  const options = ['Apple Maps', 'Google Maps', 'Cancelar'];

  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: 'Cómo llegar',
      options,
      cancelButtonIndex: 2,
    },
    (index) => {
      if (index === 0) open(appleMapsUrl(coordinates, label));
      if (index === 1) {
        open(
          `comgooglemaps://?daddr=${latitude},${longitude}&directionsmode=driving`
        );
      }
    }
  );
}

// ---------------------------------------------------------------------------
// Rutas con varias paradas (itinerarios del asistente)
// ---------------------------------------------------------------------------

type RouteMode = 'walking' | 'driving';

/**
 * Google Maps: la API de URLs admite paradas intermedias (`waypoints`). Sin
 * `origin` parte de la ubicación actual del usuario.
 */
function googleRouteUrl(stops: Coordinates[], mode: RouteMode) {
  const point = (c: Coordinates) => `${c.latitude},${c.longitude}`;
  const last = stops[stops.length - 1];
  const middle = stops.slice(0, -1).map(point).join('|');

  let url = `https://www.google.com/maps/dir/?api=1&destination=${point(last)}&travelmode=${mode}`;
  if (middle) url += `&waypoints=${encodeURIComponent(middle)}`;
  return url;
}

/**
 * Apple Maps: encadena los destinos con `+to:` en `daddr`. Sin `saddr`
 * parte de la ubicación actual.
 */
function appleRouteUrl(stops: Coordinates[], mode: RouteMode) {
  const daddr = stops.map((c) => `${c.latitude},${c.longitude}`).join('+to:');
  return `http://maps.apple.com/?daddr=${daddr}&dirflg=${mode === 'walking' ? 'w' : 'd'}`;
}

/**
 * Abre en el mapa una ruta que pasa por todas las paradas, en orden.
 * Misma regla que `openDirections`: en iOS el usuario elige Apple Maps o
 * Google Maps; en Android va directo a Google Maps.
 */
export async function openRoute(stops: Coordinates[], mode: RouteMode = 'walking') {
  const valid = stops.filter((s) => !!s.latitude && !!s.longitude);
  if (valid.length === 0) {
    Alert.alert('Ubicación no disponible', 'Estos lugares no tienen coordenadas registradas.');
    return;
  }

  if (Platform.OS !== 'ios') {
    await open(googleRouteUrl(valid, mode));
    return;
  }

  ActionSheetIOS.showActionSheetWithOptions(
    { title: 'Abrir ruta', options: ['Apple Maps', 'Google Maps', 'Cancelar'], cancelButtonIndex: 2 },
    (index) => {
      if (index === 0) open(appleRouteUrl(valid, mode));
      if (index === 1) open(googleRouteUrl(valid, mode));
    }
  );
}
