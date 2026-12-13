import { mount } from 'svelte';
import './ui/theme.css';
import App from './App.svelte';
import './ui/debug';

const app = mount(App, { target: document.getElementById('app')! });
export default app;
