/**
 * Seaded: server ja võti (frontend/README.md "Ühendus serveriga").
 * Bonjour leitud serverid on esimesed; käsitsi aadress on varuvariant.
 * "Kontrolli ja salvesta" kutsub `GET /api/info` ja `GET /ready`.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TextInput } from 'react-native';
import { ApiError, KNOWN_API_VERSION, normalizeBaseUrl } from '../api/client';
import { getInfo, getReady } from '../api/endpoints';
import type { ServerInfo } from '../api/types';
import { Button, Card, Label, Muted, Row, Screen, Title, Warning, colors, styles } from '../components/ui';
import { useDiscovery } from '../lib/discovery';
import { useSettings } from '../lib/settings';

export default function Settings() {
  const { conn, save, setInfo } = useSettings();
  const discovery = useDiscovery();
  const [url, setUrl] = useState(conn?.baseUrl ?? '');
  const [token, setToken] = useState(conn?.token ?? '');
  const [authHint, setAuthHint] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ info?: ServerInfo; ready?: boolean; error?: string } | null>(null);

  useEffect(() => {
    if (conn) {
      setUrl(conn.baseUrl);
      setToken(conn.token ?? '');
    }
  }, [conn]);

  const check = async () => {
    if (!url.trim()) {
      setResult({ error: 'Sisesta serveri aadress.' });
      return;
    }
    const baseUrl = normalizeBaseUrl(url);
    const candidate = { baseUrl, token: token.trim() || null };
    setChecking(true);
    setResult(null);
    try {
      const [info, ready] = await Promise.all([getInfo(candidate), getReady(candidate)]);
      await save(baseUrl, candidate.token);
      setInfo(info);
      setUrl(baseUrl);
      setResult({ info, ready });
    } catch (err) {
      const message =
        err instanceof ApiError && err.code === 'unauthorized'
          ? 'Vale võti. Kontrolli serveri API_TOKEN-it.'
          : err instanceof Error
            ? err.message
            : String(err);
      setResult({ error: message });
    } finally {
      setChecking(false);
    }
  };

  return (
    <Screen>
      <Card>
        <Title>Leitud serverid</Title>
        {!discovery.available && (
          <Muted>Automaatne leidmine (Bonjour) töötab ainult development buildis, mitte Expo Go-s. Sisesta aadress käsitsi.</Muted>
        )}
        {discovery.available && discovery.servers.length === 0 && (
          <Row>
            {discovery.scanning && <ActivityIndicator color={colors.primary} />}
            <Muted>Otsin kohtvõrgust serverit…</Muted>
          </Row>
        )}
        {discovery.servers.map((s) => (
          <Button
            key={s.name}
            variant={normalizeBaseUrl(url) === s.url ? 'primary' : 'secondary'}
            title={`${s.name} · ${s.url}${s.version ? ` · v${s.version}` : ''}${s.authRequired ? ' · vajab võtit' : ''}`}
            onPress={() => {
              setUrl(s.url);
              setAuthHint(s.authRequired);
            }}
          />
        ))}
      </Card>

      <Card>
        <Title>Server</Title>
        <Label>Aadress</Label>
        <TextInput
          style={styles.input}
          value={url}
          onChangeText={setUrl}
          placeholder="http://192.168.1.10:3000"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Muted>Emulaatorist: Android http://10.0.2.2:3000, iOS simulaator http://localhost:3000.</Muted>
        <Label>Võti (API_TOKEN)</Label>
        <TextInput
          style={styles.input}
          value={token}
          onChangeText={setToken}
          placeholder={authHint ? 'See server vajab võtit' : 'Tühi, kui server on avatud'}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <Button title="Kontrolli ja salvesta" onPress={check} loading={checking} />
      </Card>

      {result?.error && <Warning>{result.error}</Warning>}
      {result?.info && (
        <Card>
          <Title>Ühendus on korras</Title>
          <Text>
            Server {result.info.version} (API {result.info.apiVersion})
          </Text>
          <Text>Claude vastane: {result.info.claudeAvailable ? 'saadaval' : 'pole saadaval'}</Text>
          <Text>Push-teavitused: {result.info.pushAvailable ? 'saadaval' : 'pole saadaval'}</Text>
          {result.info.apiVersion > KNOWN_API_VERSION && <Warning>Server on uuem kui äpp. Uuenda äppi.</Warning>}
          {result.ready === false && <Warning>Server ei saa praegu mänge salvestada.</Warning>}
          <Button title="Valmis" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </Card>
      )}
    </Screen>
  );
}
