import { useState, useEffect, useRef, useCallback } from 'react';

interface AudioRecorderProps {
  onSendAudio: (audioBlob: Blob, durationSeconds: number) => void;
  onCancel: () => void;
  onRecordingStatusChange?: (isRecording: boolean) => void;
}

export default function AudioRecorder({
  onSendAudio,
  onCancel,
  onRecordingStatusChange,
}: AudioRecorderProps) {
  const [isPaused, setIsPaused] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  // Clean up streams & audio context
  const cleanup = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (onRecordingStatusChange) {
      onRecordingStatusChange(false);
    }
  }, [onRecordingStatusChange]);

  // Audio level visualizer
  const monitorAudioLevel = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateLevel = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
        animFrameRef.current = requestAnimationFrame(updateLevel);
      };
      updateLevel();
    } catch {
      // AudioContext may not be supported or allowed
    }
  }, []);

  // Start recording on mount
  useEffect(() => {
    let isMounted = true;

    async function startRecording() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        if (!isMounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        // Choose supported mimeType
        let mimeType = 'audio/webm;codecs=opus';
        if (!MediaRecorder.isTypeSupported(mimeType)) {
          if (MediaRecorder.isTypeSupported('audio/webm')) {
            mimeType = 'audio/webm';
          } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
            mimeType = 'audio/ogg';
          } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
            mimeType = 'audio/mp4';
          } else {
            mimeType = '';
          }
        }

        const options = mimeType ? { mimeType } : undefined;
        const mediaRecorder = new MediaRecorder(stream, options);
        mediaRecorderRef.current = mediaRecorder;
        audioChunksRef.current = [];

        mediaRecorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            audioChunksRef.current.push(e.data);
          }
        };

        mediaRecorder.start(100); // chunk every 100ms
        startTimeRef.current = Date.now();
        if (onRecordingStatusChange) onRecordingStatusChange(true);

        monitorAudioLevel(stream);

        timerRef.current = setInterval(() => {
          setDuration((prev) => prev + 1);
        }, 1000);
      } catch (err) {
        console.error('Error accessing microphone:', err);
        alert('Could not access your microphone. Please grant microphone permissions.');
        onCancel();
      }
    }

    startRecording();

    return () => {
      isMounted = false;
      cleanup();
    };
  }, [monitorAudioLevel, onCancel, cleanup, onRecordingStatusChange]);

  const handlePauseResume = () => {
    if (!mediaRecorderRef.current) return;
    if (isPaused) {
      mediaRecorderRef.current.resume();
      setIsPaused(false);
      timerRef.current = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);
    } else {
      mediaRecorderRef.current.pause();
      setIsPaused(true);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  const handleCancel = () => {
    cleanup();
    onCancel();
  };

  const handleSend = () => {
    if (!mediaRecorderRef.current) return;

    const finalDuration = Math.max(1, duration);
    const mimeType = mediaRecorderRef.current.mimeType || 'audio/webm';

    mediaRecorderRef.current.onstop = () => {
      const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
      cleanup();
      onSendAudio(audioBlob, finalDuration);
    };

    if (mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  // Generate dynamic waveform bars based on audio level
  const barsCount = 20;

  return (
    <div className="flex-1 flex items-center justify-between bg-whatsapp-input-bg/70 dark:bg-whatsapp-panel border border-whatsapp-border/80 rounded-2xl px-4 py-2 shadow-inner animate-fade-in">
      {/* Left: Trash / Cancel */}
      <button
        type="button"
        onClick={handleCancel}
        className="w-9 h-9 rounded-full flex items-center justify-center text-red-500 hover:bg-red-500/10 transition-colors flex-shrink-0"
        title="Discard voice message"
      >
        <span className="material-symbols-outlined" style={{ fontSize: '22px' }}>delete</span>
      </button>

      {/* Center: Live Recording Indicator, Timer & Dynamic Soundwave */}
      <div className="flex-1 flex items-center gap-3 px-3 min-w-0">
        {/* Pulsating red dot */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="relative flex h-3 w-3">
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75 ${isPaused ? 'hidden' : ''}`} />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500" />
          </span>
          <span className="text-xs font-mono font-bold text-whatsapp-text tracking-wider">
            {formatTimer(duration)}
          </span>
        </div>

        {/* Dynamic sound wave visualizer */}
        <div className="flex-1 flex items-center justify-center gap-[3px] h-8 overflow-hidden px-2">
          {Array.from({ length: barsCount }).map((_, i) => {
            // Calculate a wave pattern height influenced by audioLevel
            const offset = Math.sin((i / barsCount) * Math.PI) * 0.8 + 0.2;
            const variance = (Math.sin(i * 1.5 + Date.now() / 200) + 1) * 0.3;
            const dynamicScale = isPaused ? 0.2 : Math.max(0.15, (audioLevel / 100) * offset + variance * 0.4);
            const heightPx = Math.max(4, Math.round(dynamicScale * 26));

            return (
              <div
                key={i}
                className="w-1 rounded-full bg-whatsapp-teal transition-all duration-75"
                style={{
                  height: `${heightPx}px`,
                  opacity: isPaused ? 0.4 : 0.85,
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Right: Pause/Resume + Send */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          type="button"
          onClick={handlePauseResume}
          className="w-9 h-9 rounded-full flex items-center justify-center text-whatsapp-text-secondary hover:text-whatsapp-text hover:bg-whatsapp-hover transition-colors"
          title={isPaused ? 'Resume recording' : 'Pause recording'}
        >
          <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>
            {isPaused ? 'play_arrow' : 'pause'}
          </span>
        </button>

        <button
          type="button"
          onClick={handleSend}
          disabled={duration < 1 && audioChunksRef.current.length === 0}
          className="w-10 h-10 rounded-full bg-whatsapp-teal hover:bg-whatsapp-teal-dark text-white flex items-center justify-center shadow-md transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
          title="Send voice message"
        >
          <span className="material-symbols-outlined" style={{ fontSize: '20px', fontVariationSettings: "'FILL' 1" }}>
            send
          </span>
        </button>
      </div>
    </div>
  );
}
