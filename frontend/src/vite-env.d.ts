/// <reference types="vite/client" />

/** A gyökér package.json verziója (vite.config.ts) */
declare const __APP_VERSION__: string;

declare module '*.geojson' {
  const value: {
    type: 'FeatureCollection';
    features: Array<{
      type: 'Feature';
      properties: Record<string, unknown>;
      geometry: { type: string; coordinates: unknown };
    }>;
  };
  export default value;
}
