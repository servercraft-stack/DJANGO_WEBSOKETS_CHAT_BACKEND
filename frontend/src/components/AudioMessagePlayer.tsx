import { useState, useEffect, useRef, useMemo } from 'react';

interface AudioMessagePlayerProps {
  src: string;
  durationSeconds?: number | null;
  isOwnMessage?: boolean;
}

// Global active audio coordinator so only one voice message plays at a time
let globalCurrentAudio: HTMLAudioElement | null = null;
let globalStopCallback: (() => void) | null = null;

export default function AudioMessagePlayer({
  src,
  durationSeconds,
  isOwnMessage = false,
}: AudioMessagePlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSeconds || 0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Normalize media URL
  const audioUrl = useMemo(() => {
    if (!src) return '';
    if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
      return src;
    }
    return `${window.location.origin}${src.startsWith('/') ? '' : '/'}${src}`;
  }, [src]);

  // Generate a deterministic pseudo-random waveform pattern based on audioUrl
  const waveformHeights = useMemo(() => {
    const bars = 28;
    let hash = 0;
    for (let i = 0; i < audioUrl.length; i++) {
      hash = (hash << 5) - hash + audioUrl.charCodeAt(i);
      hash |= 0;
    }
    const heights: number[] = [];
    for (let i = 0; i < bars; i++) {
      const pseudo = Math.abs(Math.sin(hash + i * 0.7));
      const height = Math.max(15, Math.round(pseudo * 85 + 15));
      heights.push(height);
    }
    return heights;
  }, [audioUrl]);

  useEffect(() => {
    const audio = new Audio(audioUrl);
    audioRef.current = audio;

    const handleLoadedMetadata = () => {
      if (audio.duration && !isNaN(audio.duration) && isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
      if (globalCurrentAudio === audio) {
        globalCurrentAudio = null;
        globalStopCallback = null;
      }
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.pause();
      if (globalCurrentAudio === audio) {
        globalCurrentAudio = null;
        globalStopCallback = null;
      }
    };
  }, [audioUrl]);

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      if (globalCurrentAudio === audio) {
        globalCurrentAudio = null;
        globalStopCallback = null;
      }
    } else {
      // Pause previously playing audio
      if (globalCurrentAudio && globalCurrentAudio !== audio) {
        globalCurrentAudio.pause();
        if (globalStopCallback) globalStopCallback();
      }

      globalCurrentAudio = audio;
      globalStopCallback = () => setIsPlaying(false);

      audio.playbackRate = playbackRate;
      audio.play().then(() => {
        setIsPlaying(true);
      }).catch((err) => {
        console.warn('Audio play interrupted:', err);
      });
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const fraction = Math.max(0, Math.min(1, clickX / rect.width));
    const seekTarget = fraction * duration;

    audio.currentTime = seekTarget;
    setCurrentTime(seekTarget);
  };

  const cyclePlaybackRate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextRate = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs) || !isFinite(secs)) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className="flex items-center gap-3 py-1 px-1 min-w-[240px] max-w-[300px] select-none">
      {/* Play/Pause Button */}
      <button
        type="button"
        onClick={togglePlayPause}
        className={`w-11 h-11 rounded-full flex items-center justify-center transition-all duration-200 shadow-sm flex-shrink-0 active:scale-95 ${
          isOwnMessage
            ? 'bg-whatsapp-teal text-white hover:bg-whatsapp-teal-dark'
            : 'bg-whatsapp-teal text-white hover:bg-whatsapp-teal-dark'
        }`}
        title={isPlaying ? 'Pause' : 'Play voice message'}
      >
        <span
          className="material-symbols-outlined"
          style={{ fontSize: '24px', fontVariationSettings: "'FILL' 1" }}
        >
          {isPlaying ? 'pause' : 'play_arrow'}
        </span>
      </button>

      {/* Waveform Scrubber & Time */}
      <div className="flex-1 flex flex-col justify-center min-w-0">
        {/* Interactive Waveform */}
        <div
          onClick={handleSeek}
          className="h-8 flex items-center gap-[2.5px] cursor-pointer group/wave py-1"
          title="Click to seek"
        >
          {waveformHeights.map((heightPercent, index) => {
            const barProgress = (index / waveformHeights.length) * 100;
            const isFilled = barProgress <= progressPercent;

            return (
              <div
                key={index}
                className="flex-1 rounded-full transition-all duration-100 min-w-[2px]"
                style={{
                  height: `${Math.max(6, Math.round((heightPercent / 100) * 26))}px`,
                  backgroundColor: isFilled
                    ? (isOwnMessage ? 'var(--color-whatsapp-teal)' : '#00a884')
                    : (isOwnMessage ? 'rgba(7, 94, 84, 0.25)' : 'rgba(0, 0, 0, 0.18)'),
                }}
              />
            );
          })}
        </div>

        {/* Time and Speed Controls */}
        <div className="flex items-center justify-between mt-0.5 text-[11px] font-medium text-whatsapp-text-secondary leading-none">
          <span>{isPlaying ? formatTime(currentTime) : formatTime(duration || durationSeconds || 0)}</span>

          {/* Speed Toggle Pill */}
          <button
            type="button"
            onClick={cyclePlaybackRate}
            className="px-1.5 py-0.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20 text-[10px] font-bold text-whatsapp-text-secondary transition-colors"
            title="Change playback speed"
          >
            {playbackRate}x
          </button>
        </div>
      </div>
    </div>
  );
}
