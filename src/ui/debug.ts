import { app } from './state.svelte';
import { wantsOpfs } from '../storage/opfs-dev';
/** e2e only: expose state for diagnostics when running against OPFS. */
if (wantsOpfs()) (window as any).__app = app;
