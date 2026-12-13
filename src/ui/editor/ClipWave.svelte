<script lang="ts">
  import { app } from '../state.svelte';
  import { beatToSec } from '../../core/grid';
  import type { Clip } from '../../core/types';

  let { clip, width, height = 46 }: { clip: Clip; width: number; height?: number } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let peaks = $state<Float32Array | null>(null);

  $effect(() => { void app.peaks(clip.source).then(p => (peaks = p)); });

  $effect(() => {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(width));
    canvas.width = w * dpr;
    canvas.height = height * dpr;
    const g = canvas.getContext('2d')!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, height);
    const info = app.srcInfo(clip.source);
    if (!peaks || !info) return;
    const buckets = peaks.length / 2;
    const s0 = beatToSec(info.grid, clip.startBeat), s1 = beatToSec(info.grid, clip.endBeat);
    const b0 = (s0 / info.durationSec) * buckets, b1 = (s1 / info.durationSec) * buckets;
    g.fillStyle = 'rgba(255,255,255,0.75)';
    const mid = height / 2;
    for (let x = 0; x < w; x++) {
      const a = Math.floor(b0 + ((b1 - b0) * x) / w), b = Math.max(a + 1, Math.floor(b0 + ((b1 - b0) * (x + 1)) / w));
      let mn = 0, mx = 0;
      for (let i = a; i < b; i++) {
        if (i < 0 || i >= buckets) continue;
        if (peaks[2 * i] < mn) mn = peaks[2 * i];
        if (peaks[2 * i + 1] > mx) mx = peaks[2 * i + 1];
      }
      const top = mid - mx * mid * 0.95, h = Math.max(1, (mx - mn) * mid * 0.95);
      g.fillRect(x, top, 1, h);
    }
  });
</script>

<canvas bind:this={canvas} style:width="{width}px" style:height="{height}px"></canvas>

<style>
  canvas { display: block; pointer-events: none; }
</style>
