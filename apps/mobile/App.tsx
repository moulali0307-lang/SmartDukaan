import React, { useRef, useState } from "react";

import {
  ActivityIndicator,
  Linking,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import WebView from "react-native-webview";
import type { WebViewNavigation } from "react-native-webview";

const configuredUrl =
  process.env.EXPO_PUBLIC_WEB_URL?.trim() || "";

function isAllowedUrl(value: string): boolean {
  try {
    const target = new URL(value);

    if (target.username || target.password) {
      return false;
    }

    return target.protocol === "https:";
  } catch {
    return false;
  }
}

export default function App() {
  const webRef = useRef<WebView<Record<never, never>>>(null);

  const [url, setUrl] = useState(configuredUrl);
  const [activeUrl, setActiveUrl] = useState(
    isAllowedUrl(configuredUrl) ? configuredUrl : ""
  );

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);

  function connect() {
    const candidate = url.trim();

    if (!isAllowedUrl(candidate)) {
      setError("Enter a valid HTTPS Mana Business URL.");
      return;
    }

    setError("");
    setActiveUrl(candidate);
  }

  if (!activeUrl && !__DEV__) {
    return (
      <SafeAreaView style={styles.setup}>
        <View style={styles.card}>
          <Text style={styles.heading}>Mana Business</Text>
          <Text style={styles.description}>
            This build has no valid business address. Contact your administrator for a configured build.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!activeUrl) {
    return (
      <SafeAreaView style={styles.setup}>
        <StatusBar barStyle="light-content" />

        <View style={styles.logo}>
          <Text style={styles.logoText}>MB</Text>
        </View>

        <Text style={styles.brand}>Mana Business</Text>

        <Text style={styles.subtitle}>
          Your business. One powerful platform.
        </Text>

        <View style={styles.card}>
          <Text style={styles.heading}>
            Connect your business
          </Text>

          <Text style={styles.description}>
            Enter your trusted Mana Business HTTPS address.
            Verify the address before signing in.
          </Text>

          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://your-business-domain"
            placeholderTextColor="#84958f"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.input}
          />

          {!!error && (
            <Text style={styles.error}>{error}</Text>
          )}

          <Pressable
            style={styles.button}
            onPress={connect}
          >
            <Text style={styles.buttonText}>
              Connect securely
            </Text>
          </Pressable>
        </View>

        <Text style={styles.footer}>
          Mana Business - Development Preview
        </Text>
      </SafeAreaView>
    );
  }

  const allowedOrigin = new URL(activeUrl).origin;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (canGoBack) {
              webRef.current?.goBack();
            }
          }}
        >
          <Text style={styles.headerAction}>
            {canGoBack ? "Back" : "MB"}
          </Text>
        </Pressable>

        <Text style={styles.headerTitle}>
          Mana Business
        </Text>

        <Pressable
          onPress={() => webRef.current?.reload()}
        >
          <Text style={styles.headerAction}>
            Refresh
          </Text>
        </Pressable>
      </View>

      {loading && (
        <ActivityIndicator
          color="#13795b"
          style={styles.loader}
        />
      )}

      {!!error && (
        <View style={styles.errorPanel}>
          <Text style={styles.error}>{error}</Text>

          <Pressable
            onPress={() => {
              setError("");
              webRef.current?.reload();
            }}
          >
            <Text style={styles.retry}>Retry</Text>
          </Pressable>
        </View>
      )}

      <WebView<Record<never, never>>
        ref={webRef}
        source={{ uri: activeUrl }}
        // WebView opens unmatched schemes externally. Route every scheme
        // through the restrictive callback below before allowing any handoff.
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="never"
        allowFileAccess={false}
        allowUniversalAccessFromFileURLs={false}
        javaScriptCanOpenWindowsAutomatically={false}
        setSupportMultipleWindows={false}
        onLoadStart={() => {
          setLoading(true);
          setError("");
        }}
        onLoadEnd={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setError(
            "Unable to connect. Check your internet and server."
          );
        }}
        onNavigationStateChange={(state: WebViewNavigation) => {
          setCanGoBack(state.canGoBack);
        }}
        onShouldStartLoadWithRequest={(request: { url: string }) => {
          try {
            const target = new URL(request.url);
            if (target.username || target.password) return false;

            if (
              target.protocol === "https:" &&
              target.origin === allowedOrigin
            ) {
              return true;
            }

            if (
              target.protocol === "https:" &&
              !target.port && ["wa.me", "api.whatsapp.com"].includes(
                target.hostname
              )
            ) {
              Linking.openURL(target.href).catch(() => {
                setError("Unable to open WhatsApp.");
              });
            }

            return false;
          } catch {
            return false;
          }
        }}
        style={styles.webview}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  setup: {
    flex: 1,
    backgroundColor: "#103d32",
    justifyContent: "center",
    padding: 24,
  },
  logo: {
    alignSelf: "center",
    backgroundColor: "#d8b86c",
    borderRadius: 22,
    width: 80,
    height: 80,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 18,
  },
  logoText: {
    fontSize: 30,
    fontWeight: "800",
    color: "#103d32",
  },
  brand: {
    fontSize: 32,
    fontWeight: "800",
    color: "#ffffff",
    textAlign: "center",
  },
  subtitle: {
    color: "#c3d8d0",
    textAlign: "center",
    marginTop: 10,
    marginBottom: 32,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 24,
  },
  heading: {
    fontSize: 22,
    fontWeight: "700",
    color: "#163e33",
  },
  description: {
    color: "#64748b",
    marginTop: 12,
    marginBottom: 18,
    lineHeight: 22,
  },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5d1",
    borderRadius: 12,
    padding: 14,
    color: "#163e33",
    marginBottom: 14,
  },
  button: {
    backgroundColor: "#13795b",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 16,
  },
  footer: {
    color: "#a8c5bb",
    textAlign: "center",
    marginTop: 28,
    fontSize: 12,
  },
  container: {
    flex: 1,
    backgroundColor: "#103d32",
  },
  header: {
    backgroundColor: "#103d32",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
  },
  headerTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
  },
  headerAction: {
    color: "#d8b86c",
    fontWeight: "600",
  },
  loader: {
    padding: 8,
    backgroundColor: "#ffffff",
  },
  webview: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  error: {
    color: "#b91c1c",
    marginBottom: 10,
  },
  errorPanel: {
    padding: 16,
    backgroundColor: "#fff1f2",
  },
  retry: {
    color: "#13795b",
    fontWeight: "700",
  },
});