/**
 * Male kell. Server saadab `clock` (ms) iga uuendusega; käiva poole aega
 * vähendatakse äpis iga sekundi tagant, kuni tuleb uus seis.
 */
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { Clock as ClockState, Color } from '../api/types';
import { colorName } from '../lib/moves';
import { colors } from './ui';

function format(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function Clock({ clock, running }: { clock: ClockState; running: boolean }) {
  const [receivedAt, setReceivedAt] = useState(Date.now());
  const [, tick] = useState(0);

  useEffect(() => setReceivedAt(Date.now()), [clock]);
  useEffect(() => {
    if (!running || !clock.running) return;
    const timer = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [running, clock.running]);

  const elapsed = running && clock.running ? Date.now() - receivedAt : 0;
  const time = (c: Color) => (clock.running === c ? clock[c] - elapsed : clock[c]);

  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(['white', 'black'] as const).map((c) => (
        <View
          key={c}
          style={{
            flex: 1,
            padding: 8,
            borderRadius: 8,
            alignItems: 'center',
            backgroundColor: clock.running === c ? colors.primary : colors.card,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Text style={{ color: clock.running === c ? colors.primaryText : colors.muted, fontSize: 12 }}>{colorName(c)}</Text>
          <Text style={{ color: clock.running === c ? colors.primaryText : colors.text, fontSize: 22, fontVariant: ['tabular-nums'] }}>
            {format(time(c))}
          </Text>
        </View>
      ))}
    </View>
  );
}
