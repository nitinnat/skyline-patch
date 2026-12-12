import { precompress } from '../server/precompress.mjs'

precompress(process.argv[2] ?? 'dist')
