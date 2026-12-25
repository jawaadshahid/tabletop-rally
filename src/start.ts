import { restore } from './profile.ts'

void restore().then(() => import('./main.ts'))
