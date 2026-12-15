import { sceneModules } from '../farm/useFarmScene'

// The farm's scene code is imported on its first mount, which on a busy machine can outlast a test's wait for the farm
// to show. A file that mounts the farm imports it up front, so the cost is paid once and outside every test.
export const loadFarmScene = () => Promise.all(sceneModules())
