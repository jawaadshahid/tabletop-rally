import { setupInstall } from './install.ts'
import { restore } from './profile.ts'

setupInstall(window, document.querySelector<HTMLButtonElement>('#menu-install')!, document.querySelector<HTMLDialogElement>('#install-guide')!)

void restore().then(() => import('./main.ts'))
