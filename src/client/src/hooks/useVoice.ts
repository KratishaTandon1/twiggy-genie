import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useVoice(opts: {
  onFinalTranscript: (text: string) => void;
  onInterimTranscript?: (text: string) => void;
}) {
  const [supported] = useState(() => Boolean(getSpeechRecognitionCtor()));
  const [ttsSupported] = useState(() => typeof window !== 'undefined' && 'speechSynthesis' in window);
  const [listening, setListening] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const [lang, setLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    setError(null);
    stopListening();

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.continuous = false;
    recognition.interimResults = true;

    let finalText = '';
    recognition.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const chunk = ev.results[i][0]?.transcript ?? '';
        if (ev.results[i].isFinal) finalText += chunk;
        else interim += chunk;
      }
      if (interim) opts.onInterimTranscript?.(interim);
    };

    recognition.onerror = (ev) => {
      if (ev.error !== 'aborted') {
        setError(`Voice error: ${ev.error}`);
      }
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
      const trimmed = finalText.trim();
      if (trimmed) {
        opts.onFinalTranscript(trimmed);
      }
    };

    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  }, [lang, opts, stopListening]);

  const speak = useCallback(
    (text: string) => {
      if (!speakEnabled || !ttsSupported || !text) return;
      try {
        window.speechSynthesis.cancel();
        // Strip markdown syntax for natural TTS playback
        const clean = text
          .replace(/[*_`#>~]+/g, '')
          .replace(/₹/g, 'rupees ')
          .slice(0, 420);
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = lang;
        utter.rate = 1.04;
        window.speechSynthesis.speak(utter);
      } catch {
        // Non-fatal TTS error
      }
    },
    [lang, speakEnabled, ttsSupported],
  );

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return {
    supported,
    ttsSupported,
    listening,
    speakEnabled,
    setSpeakEnabled,
    lang,
    setLang,
    error,
    startListening,
    stopListening,
    speak,
  };
}
