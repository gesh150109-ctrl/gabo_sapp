import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import * as Notifications from 'expo-notifications';

import { supabase } from '@/src/lib/supabase';
import { storage } from '@/src/utils/storage';

WebBrowser.maybeCompleteAuthSession();

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface User {
  user_id: string;
  email: string;
  full_name: string;
  university_code: string;
  phone_number: string;
  role: string;
  is_active: boolean;
  absences_count: number;
  profile_picture?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const registerPushToken = async (
    userId: string,
    accessToken: string,
  ) => {
    try {
      const { status } =
        await Notifications.requestPermissionsAsync();

      if (status !== 'granted') {
        return;
      }

      const tokenResp =
        await Notifications.getDevicePushTokenAsync();

      await fetch(`${BACKEND_URL}/api/register-push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          user_id: userId,
          platform: Platform.OS,
          device_token: tokenResp.data,
        }),
      });
    } catch (error) {
      console.log('Push registration error:', error);
    }
    
  };

  const loadBackendUser = async (accessToken: string) => {
    try {
      const response = await fetch(
        `${BACKEND_URL}/api/auth/me`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );

      if (!response.ok) {
        const errorData = await response
          .json()
          .catch(() => null);

        throw new Error(
          errorData?.detail ||
            'No se pudo validar el usuario',
        );
      }

      const userData = await response.json();

      await storage.secureSet(
        'session_token',
        accessToken,
      );

      setUser(userData);

      await registerPushToken(
        userData.user_id,
        accessToken,
      );
    } catch (error) {
      console.error('Backend user error:', error);

      await storage.secureRemove('session_token');
      setUser(null);

      throw error;
    }
  };

  const checkSession = async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        await storage.secureRemove('session_token');
        setUser(null);
        return;
      }

      await loadBackendUser(session.access_token);
    } catch (error) {
      console.error('Session check error:', error);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

 const login = async () => {
  try {
    console.log("LOGIN 1 - Inicio");

    let redirectUrl: string;

    if (Platform.OS === "web") {
      redirectUrl = `${window.location.origin}/`;
    } else {
      redirectUrl = Linking.createURL("");
    }

    console.log("LOGIN 2 - Redirect URL:", redirectUrl);

    const { data, error } =
      await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: Platform.OS !== "web",
        },
      });

    console.log("LOGIN 3 - signInWithOAuth:", data);

    if (error) {
      console.log("LOGIN ERROR:", error);
      throw error;
    }

    if (Platform.OS !== "web" && data.url) {
      console.log("LOGIN 4 - Antes de openAuthSession");

      const result =
        await WebBrowser.openAuthSessionAsync(
          data.url,
          redirectUrl,
        );

      console.log("LOGIN 5 - Resultado:", result);

      if (
        result.type === "success" &&
        result.url
      ) {
        console.log("LOGIN 6 - URL recibida:", result.url);

        const parsedUrl = new URL(result.url);

        const hashParams = new URLSearchParams(
          parsedUrl.hash.replace("#", "")
        );

        const accessToken =
          hashParams.get("access_token");

        const refreshToken =
          hashParams.get("refresh_token");

        console.log(
          "LOGIN 7 - Tokens:",
          !!accessToken,
          !!refreshToken
        );

        if (accessToken && refreshToken) {
          const {
            data: sessionData,
            error: sessionError,
          } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          console.log(
            "LOGIN 8 - setSession:",
            sessionData
          );

          if (sessionError) {
            console.log(
              "LOGIN 8 ERROR:",
              sessionError
            );
            throw sessionError;
          }

          if (sessionData.session?.access_token) {
            console.log(
              "LOGIN 9 - Cargando usuario..."
            );

            await loadBackendUser(
              sessionData.session.access_token
            );

            console.log(
              "LOGIN 10 - Login completado"
            );
          }
        } else {
          console.log(
            "LOGIN 7 ERROR - No llegaron los tokens"
          );
        }
      } else {
        console.log(
          "LOGIN CANCELADO:",
          result
        );
      }
    }
  } catch (error) {
    console.error("LOGIN EXCEPCIÓN:", error);
    alert("Error al iniciar sesión");
  }
};
  

  const logout = async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.access_token) {
        await fetch(`${BACKEND_URL}/api/auth/logout`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });
      }

      await supabase.auth.signOut();
      await storage.secureRemove('session_token');

      setUser(null);
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  const refreshUser = async () => {
    await checkSession();
  };

  useEffect(() => {
  const {
    data: authListener,
  } = supabase.auth.onAuthStateChange(
    (event, session) => {
      // checkSession se encarga de la sesión inicial.
      // Evitamos procesarla dos veces al recargar la página.
      if (event === 'INITIAL_SESSION') {
        return;
      }

      void (async () => {
        if (session?.access_token) {
          try {
            await loadBackendUser(
              session.access_token,
            );
          } catch {
            await supabase.auth.signOut();
          }
        } else {
          await storage.secureRemove(
            'session_token',
          );
          setUser(null);
        }

        setLoading(false);
      })();
    },
  );

  void checkSession();

  return () => {
    authListener.subscription.unsubscribe();
  };
}, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      'useAuth must be used within AuthProvider',
    );
  }

  return context;
};