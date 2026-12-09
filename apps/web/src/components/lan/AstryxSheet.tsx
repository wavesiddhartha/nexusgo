'use client';

// Kept in its own module so Astryx's styles (~300 KB) load with the sheet code, after first paint, not before it.
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';

export { BottomSheet as default } from '@astryxdesign/core/BottomSheet';
