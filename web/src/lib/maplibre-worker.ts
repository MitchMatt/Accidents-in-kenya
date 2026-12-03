// MapLibre 6 looks for `maplibre-gl-worker.mjs` beside its own module, which a
// bundler doesn't emit. Let Vite bundle the worker and point MapLibre at it.
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

setWorkerUrl(workerUrl)
