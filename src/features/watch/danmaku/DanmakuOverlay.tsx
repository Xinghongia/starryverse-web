import { useEffect, useRef, useState, type RefObject } from 'react';
import type { DanmakuItem } from '../../../lib/myuko';
import { DanmakuEngine, danmakuXAt } from './engine';
import type { DanmakuSettings } from './settings';
import styles from './danmaku.module.css';

const FONT_FAMILY =
  '"MiSans", "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

export function DanmakuOverlay({
  videoRef,
  items,
  settings,
  clearEpoch,
  episodeKey,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  items: DanmakuItem[];
  settings: DanmakuSettings;
  clearEpoch: number;
  episodeKey: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef(new DanmakuEngine());
  const lastEpisodeRef = useRef(episodeKey);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const sizeRef = useRef(size);
  const settingsRef = useRef(settings);
  const itemsRef = useRef(items);
  const drawRef = useRef<() => void>(() => {});
  const configureRef = useRef<() => void>(() => {});

  useEffect(() => {
    sizeRef.current = size;
  }, [size]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const draw = () => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const { width, height } = sizeRef.current;
    context.clearRect(0, 0, width, height);
    const current = settingsRef.current;
    if (!current.enabled || width <= 0 || height <= 0) return;

    const nowMs = video.currentTime * 1000;
    const frames = engineRef.current.activeAt(nowMs);
    if (!frames.length) return;

    context.save();
    context.globalAlpha = current.opacity;
    context.font = `600 ${current.fontSize}px ${FONT_FAMILY}`;
    context.textBaseline = 'top';
    context.lineJoin = 'round';
    context.lineWidth = Math.max(2, current.fontSize * 0.14);
    context.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    for (const frame of frames) {
      const x = danmakuXAt(frame, nowMs, width);
      context.strokeText(frame.item.text, x, frame.top);
      context.fillStyle = frame.item.color;
      context.fillText(frame.item.text, x, frame.top);
    }
    context.restore();
  };

  // 最新一帧的绘制函数放进 ref，播放循环和尺寸变化都调用它。
  useEffect(() => {
    drawRef.current = draw;
    configureRef.current = () => {
      engineRef.current.configure(
        itemsRef.current,
        sizeRef.current.width,
        sizeRef.current.height,
        {
          fontSize: settingsRef.current.fontSize,
          area: settingsRef.current.area,
          speed: settingsRef.current.speed,
        },
      );
      drawRef.current();
    };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      setSize((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height },
      );
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(size.width * dpr));
    canvas.height = Math.max(1, Math.round(size.height * dpr));
    const context = canvas.getContext('2d');
    context?.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawRef.current();
  }, [size.width, size.height]);

  // 换集/换线路或尺寸变化时立即重建分道，避免旧弹幕串到新一集。
  useEffect(() => {
    if (lastEpisodeRef.current !== episodeKey) {
      engineRef.current.resetMuted();
      lastEpisodeRef.current = episodeKey;
    }
    configureRef.current();
  }, [items, size.width, size.height, episodeKey]);

  // 拖动字号/范围/速度滑杆时合并重建，避免整集几万条弹幕每帧重排。
  useEffect(() => {
    const timer = window.setTimeout(() => configureRef.current(), 120);
    return () => window.clearTimeout(timer);
  }, [settings.fontSize, settings.area, settings.speed]);

  useEffect(() => {
    if (!settings.enabled) {
      drawRef.current();
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    let running = false;

    const loop = () => {
      drawRef.current();
      if (!video.paused && !video.ended) {
        frame = requestAnimationFrame(loop);
      } else {
        running = false;
      }
    };
    const start = () => {
      if (running) return;
      running = true;
      frame = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(frame);
      drawRef.current();
    };
    const onSeek = () => drawRef.current();

    video.addEventListener('play', start);
    video.addEventListener('pause', stop);
    video.addEventListener('seeking', onSeek);
    video.addEventListener('seeked', onSeek);
    if (video.paused) drawRef.current();
    else start();

    return () => {
      cancelAnimationFrame(frame);
      video.removeEventListener('play', start);
      video.removeEventListener('pause', stop);
      video.removeEventListener('seeking', onSeek);
      video.removeEventListener('seeked', onSeek);
    };
  }, [settings.enabled, videoRef]);

  useEffect(() => {
    drawRef.current();
  }, [settings.opacity]);

  useEffect(() => {
    if (clearEpoch <= 0) return;
    const video = videoRef.current;
    engineRef.current.clearAt((video?.currentTime ?? 0) * 1000);
    drawRef.current();
  }, [clearEpoch, videoRef]);

  return <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />;
}
