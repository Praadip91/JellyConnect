import type { PluginInfo } from '../api/jellyfin/types';

export interface KnownPlugin {
  key: 'playbackReporting' | 'jellyfinEnhanced';
  label: string;
  required: boolean;
  match: (name: string) => boolean;
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export const KNOWN_PLUGINS: KnownPlugin[] = [
  {
    key: 'playbackReporting',
    label: 'Playback Reporting',
    required: true,
    match: n => normalize(n).includes('playbackreporting'),
  },
  {
    key: 'jellyfinEnhanced',
    label: 'Jellyfin Enhanced',
    required: false,
    match: n => normalize(n).includes('jellyfinenhanced'),
  },
];

export interface PluginDetection {
  plugin: KnownPlugin;
  installed: PluginInfo | null;
  active: boolean;
}

export function detectPlugins(plugins: PluginInfo[] | null | undefined): {
  known: PluginDetection[];
  others: PluginInfo[];
} {
  const list = plugins ?? [];
  const known = KNOWN_PLUGINS.map(plugin => {
    const installed = list.find(p => p.Name && plugin.match(p.Name)) ?? null;
    return { plugin, installed, active: installed?.Status === 'Active' };
  });
  const others = list.filter(
    p => !KNOWN_PLUGINS.some(k => p.Name && k.match(p.Name)),
  );
  return { known, others };
}
