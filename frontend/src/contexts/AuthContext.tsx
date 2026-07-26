import React, { createContext, useContext, useState, useEffect } from 'react';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { storage } from '@/src/utils/storage';
import * as Notifications from 'expo-notifications';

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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const checkSession = async () => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) {
        setLoading(false);
        return;
      }

      const response = await fetch(`${BACKEND_URL}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const userData = await response.json();
        setUser(userData);
        
        // Register for push notifications
        await registerPushToken(userData.user_id, token);
      } else {
        await storage.secureRemove('session_token');
      }
    } catch (error) {
      console.error('Session check error:', error);
    } finally {
      setLoading(false);
    }
  };

  const registerPushToken = async (userId: string, token: string) => {
    try {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') return;

      const tokenResp = await Notifications.getDevicePushTokenAsync();
      
      await fetch(`${BACKEND_URL}/api/register-push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          user_id: userId,
          platform: Platform.OS,
          device_token: tokenResp.data
        })
      });
    } catch (error) {
      console.log('Push registration error:', error);
    }
  };

  const processSessionId = async (sessionId: string) => {
    try {
      const formData = new FormData();
      formData.append('session_id', sessionId);

      const response = await fetch(`${BACKEND_URL}/api/auth/session`, {
        method: 'POST',
        body: formData
      });

      if (response.ok) {
        const data = await response.json();
        await storage.secureSet('session_token', data.session_token);
        setUser(data.user);
        
        // Register for push notifications
        await registerPushToken(data.user.user_id, data.session_token);
      } else {
        const error = await response.json();
        alert(error.detail || 'Error al iniciar sesión');
      }
    } catch (error) {
      console.error('Process session error:', error);
      alert('Error al procesar la sesión');
    }
  };

  const login = async () => {
    try {
      let redirectUrl: string;
      
      if (Platform.OS === 'web') {
        redirectUrl = window.location.origin + '/';
      } else {
        redirectUrl = Linking.createURL('');
      }

      const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;

      if (Platform.OS === 'web') {
        window.location.href = authUrl;
      } else {
        const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
        
        if (result.type === 'success' && result.url) {
          const url = new URL(result.url);
          let sessionId = url.hash.replace('#session_id=', '') || url.searchParams.get('session_id');
          
          if (sessionId) {
            await processSessionId(sessionId);
          }
        }
      }
    } catch (error) {
      console.error('Login error:', error);
      alert('Error al iniciar sesión');
    }
  };

  const logout = async () => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (token) {
        await fetch(`${BACKEND_URL}/api/auth/logout`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
      }
      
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
    // Check for session_id in URL (web)
    if (Platform.OS === 'web') {
      const checkWebSession = async () => {
        const hash = window.location.hash;
        const params = new URLSearchParams(window.location.search);
        
        let sessionId = null;
        if (hash.includes('session_id=')) {
          sessionId = hash.replace('#session_id=', '');
        } else if (params.has('session_id')) {
          sessionId = params.get('session_id');
        }

        if (sessionId) {
          await processSessionId(sessionId);
          window.history.replaceState(null, '', window.location.pathname);
        } else {
          await checkSession();
        }
      };
      
      checkWebSession();
    } else {
      // Mobile: check initial URL and add listener
      const checkMobileSession = async () => {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) {
          const url = new URL(initialUrl);
          const sessionId = url.hash.replace('#session_id=', '') || url.searchParams.get('session_id');
          if (sessionId) {
            await processSessionId(sessionId);
            return;
          }
        }
        
        await checkSession();
      };

      checkMobileSession();

      // Listen for deep links
      const subscription = Linking.addEventListener('url', async ({ url }) => {
        const urlObj = new URL(url);
        const sessionId = urlObj.hash.replace('#session_id=', '') || urlObj.searchParams.get('session_id');
        if (sessionId) {
          await processSessionId(sessionId);
        }
      });

      return () => {
        subscription.remove();
      };
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
