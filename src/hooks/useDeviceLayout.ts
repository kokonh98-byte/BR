import { useEffect, useState } from 'react';

export interface DeviceLayout {
  width: number;
  height: number;
  isTouch: boolean;
  isLandscape: boolean;
  isPhone: boolean;
  isPhoneLandscape: boolean;
  isPhonePortrait: boolean;
  isCompactHeight: boolean;
}

function measureDeviceLayout(): DeviceLayout {
  if (typeof window === 'undefined') {
    return {
      width: 1280,
      height: 720,
      isTouch: false,
      isLandscape: true,
      isPhone: false,
      isPhoneLandscape: false,
      isPhonePortrait: false,
      isCompactHeight: false,
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const isTouch =
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const isLandscape = width > height;
  const minSide = Math.min(width, height);
  const isPhone = (isTouch && minSide <= 600) || width <= 540 || height <= 500;
  const isPhoneLandscape = isPhone && isLandscape && height <= 560;
  const isPhonePortrait = isPhone && !isLandscape;
  const isCompactHeight = height <= 560;
  return {
    width,
    height,
    isTouch,
    isLandscape,
    isPhone,
    isPhoneLandscape,
    isPhonePortrait,
    isCompactHeight,
  };
}

export function useDeviceLayout(): DeviceLayout {
  const [layout, setLayout] = useState<DeviceLayout>(() => measureDeviceLayout());

  useEffect(() => {
    const sync = () => {
      const next = measureDeviceLayout();
      setLayout(next);
      const html = document.documentElement;
      html.classList.toggle('is-touch', next.isTouch);
      html.classList.toggle('is-phone', next.isPhone);
      html.classList.toggle('is-phone-landscape', next.isPhoneLandscape);
      html.classList.toggle('is-phone-portrait', next.isPhonePortrait);
      html.classList.toggle('is-compact-height', next.isCompactHeight);
    };
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);

  return layout;
}
