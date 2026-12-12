import { precompress } from '../server/precompress.ts'

precompress(process.argv[2] ?? 'dist')
