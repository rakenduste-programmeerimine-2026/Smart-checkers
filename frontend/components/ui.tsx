/** Ühised kasutajaliidese osad: värvid, nupud, valikud. */
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';

export const colors = {
  background: '#F5F2EA',
  card: '#FFFFFF',
  text: '#1F1B16',
  muted: '#6B645A',
  primary: '#7A4A1E',
  primaryText: '#FFFFFF',
  danger: '#B3261E',
  warning: '#8A5A00',
  warningBg: '#FFF3D6',
  border: '#DDD5C8',
  light: '#EED9B6',
  dark: '#9A6A44',
  boardBorder: '#5A3A1E',
  lastMove: '#C9A23A',
  hint: '#5E9E4B',
  selected: '#D08A2E',
  movable: '#2F7D32',
  whitePiece: '#FAF7F0',
  blackPiece: '#2A2520',
  pieceBorder: '#00000055',
};

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={styles.screen}>{children}</View>;
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function Warning({ children }: { children: ReactNode }) {
  return (
    <View style={styles.warning}>
      <Text style={{ color: colors.warning }}>{children}</Text>
    </View>
  );
}

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}

export function Button({ title, onPress, variant = 'primary', disabled, loading, style }: ButtonProps) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        primary ? { backgroundColor: colors.primary } : { backgroundColor: colors.card, borderColor: variant === 'danger' ? colors.danger : colors.border, borderWidth: 1 },
        (disabled || loading) && { opacity: 0.45 },
        pressed && { opacity: 0.7 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? colors.primaryText : colors.primary} />
      ) : (
        <Text style={[styles.buttonText, { color: primary ? colors.primaryText : variant === 'danger' ? colors.danger : colors.text }]}>{title}</Text>
      )}
    </Pressable>
  );
}

/** Üks valik mitmest (vastane, tase, värv, kell). */
export function Choice<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.choices}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled: o.disabled }}
            disabled={o.disabled}
            onPress={() => onChange(o.value)}
            style={[styles.choice, active && styles.choiceActive, o.disabled && { opacity: 0.4 }]}
          >
            <Text style={{ color: active ? colors.primaryText : colors.text }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ padding: 32 }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export const styles = StyleSheet.create({
  screen: { flexGrow: 1, padding: 12, gap: 12, backgroundColor: colors.background },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: 18, fontWeight: '600', color: colors.text },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 4 },
  muted: { fontSize: 13, color: colors.muted },
  warning: { backgroundColor: colors.warningBg, borderRadius: 8, padding: 10 },
  button: { borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minHeight: 46 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderRadius: 18, borderWidth: 1, borderColor: colors.border, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: colors.card },
  choiceActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 10, fontSize: 16, backgroundColor: colors.card, color: colors.text },
  listItem: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
