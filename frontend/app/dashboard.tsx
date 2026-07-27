import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
    Alert,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/src/contexts/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { storage } from '@/src/utils/storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface DashboardStats {
  total_members: number;
  pending_requests: number;
  upcoming_sessions: number;
  active_polls: number;
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const fetchStats = async () => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      // Fetch basic stats
      const [membersResp, sessionsResp, pollsResp] = await Promise.all([
        fetch(`${BACKEND_URL}/api/members`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${BACKEND_URL}/api/sessions`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${BACKEND_URL}/api/polls`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      const members = await membersResp.json();
      const sessions = await sessionsResp.json();
      const polls = await pollsResp.json();

      let pendingRequests = 0;
      if (isAdmin) {
        const requestsResp = await fetch(`${BACKEND_URL}/api/requests`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const requests = await requestsResp.json();
        pendingRequests = requests.filter((r: any) => r.status === 'pending').length;
      }

      setStats({
        total_members: members.length,
        pending_requests: pendingRequests,
        upcoming_sessions: sessions.length,
        active_polls: polls.length,
      });
    } catch (error) {
      console.error('Fetch stats error:', error);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchStats();
    setRefreshing(false);
  };

  const handleLogout = async () => {
  if (Platform.OS === 'web') {
    const confirmed = window.confirm(
      '¿Estás seguro que deseas cerrar sesión?',
    );

    if (confirmed) {
      await logout();
    }

    return;
  }

  Alert.alert(
    'Cerrar Sesión',
    '¿Estás seguro que deseas cerrar sesión?',
    [
      {
        text: 'Cancelar',
        style: 'cancel',
      },
      {
        text: 'Cerrar Sesión',
        style: 'destructive',
        onPress: () => {
          void logout();
        },
      },
    ],
  );
};

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
  contentContainerStyle={styles.scrollContent}
  refreshControl={
    Platform.OS !== 'web' ? (
      <RefreshControl
        refreshing={refreshing}
        onRefresh={onRefresh}
        tintColor="#00D9FF"
      />
    ) : undefined
  }
>
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>¡Hola, {user?.full_name?.split(' ')[0]}!</Text>
            <Text style={styles.subtitle}>Bienvenido a ByteCode</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/profile' as any)} style={styles.profileButton}>
            <Ionicons name="person-circle" size={40} color="#00D9FF" />
          </TouchableOpacity>
        </View>

        {user?.role && (
          <View style={styles.roleCard}>
            <Ionicons
              name={user.role === 'super_admin' ? 'shield-checkmark' : user.role === 'admin' ? 'shield' : 'person'}
              size={24}
              color="#00D9FF"
            />
            <Text style={styles.roleText}>
              {user.role === 'super_admin'
                ? 'Super Administrador'
                : user.role === 'admin'
                ? 'Administrador'
                : 'Miembro'}
            </Text>
          </View>
        )}

        {stats && (
          <View style={styles.statsContainer}>
            <View style={styles.statCard}>
              <Ionicons name="people" size={32} color="#00D9FF" />
              <Text style={styles.statNumber}>{stats.total_members}</Text>
              <Text style={styles.statLabel}>Miembros</Text>
            </View>

            {isAdmin && stats.pending_requests > 0 && (
              <View style={[styles.statCard, styles.statCardHighlight]}>
                <Ionicons name="mail" size={32} color="#FF6B6B" />
                <Text style={styles.statNumber}>{stats.pending_requests}</Text>
                <Text style={styles.statLabel}>Solicitudes</Text>
              </View>
            )}

            <View style={styles.statCard}>
              <Ionicons name="calendar" size={32} color="#00D9FF" />
              <Text style={styles.statNumber}>{stats.upcoming_sessions}</Text>
              <Text style={styles.statLabel}>Sesiones</Text>
            </View>

            <View style={styles.statCard}>
              <Ionicons name="bar-chart" size={32} color="#00D9FF" />
              <Text style={styles.statNumber}>{stats.active_polls}</Text>
              <Text style={styles.statLabel}>Votaciones</Text>
            </View>
          </View>
        )}

        <View style={styles.menuContainer}>
          {isAdmin && (
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => router.push('/requests' as any)}
            >
              <Ionicons name="mail" size={24} color="#00D9FF" />
              <Text style={styles.menuItemText}>Solicitudes</Text>
              <Ionicons name="chevron-forward" size={24} color="#666" />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/announcements' as any)}
          >
            <Ionicons name="megaphone" size={24} color="#00D9FF" />
            <Text style={styles.menuItemText}>Comunicados</Text>
            <Ionicons name="chevron-forward" size={24} color="#666" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/sessions' as any)}
          >
            <Ionicons name="calendar" size={24} color="#00D9FF" />
            <Text style={styles.menuItemText}>Sesiones</Text>
            <Ionicons name="chevron-forward" size={24} color="#666" />
          </TouchableOpacity>

          {isAdmin && (
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => router.push('/attendance' as any)}
            >
              <Ionicons name="checkbox" size={24} color="#00D9FF" />
              <Text style={styles.menuItemText}>Asistencia</Text>
              <Ionicons name="chevron-forward" size={24} color="#666" />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/materials' as any)}
          >
            <Ionicons name="document-text" size={24} color="#00D9FF" />
            <Text style={styles.menuItemText}>Materiales</Text>
            <Ionicons name="chevron-forward" size={24} color="#666" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/polls' as any)}
          >
            <Ionicons name="bar-chart" size={24} color="#00D9FF" />
            <Text style={styles.menuItemText}>Votaciones</Text>
            <Ionicons name="chevron-forward" size={24} color="#666" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/members' as any)}
          >
            <Ionicons name="people" size={24} color="#00D9FF" />
            <Text style={styles.menuItemText}>Miembros</Text>
            <Ionicons name="chevron-forward" size={24} color="#666" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/profile' as any)}
          >
            <Ionicons name="person" size={24} color="#00D9FF" />
            <Text style={styles.menuItemText}>Mi Perfil</Text>
            <Ionicons name="chevron-forward" size={24} color="#666" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Ionicons name="log-out" size={24} color="#FF6B6B" />
            <Text style={styles.logoutButtonText}>Cerrar Sesión</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  scrollContent: {
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  greeting: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
  },
  subtitle: {
    fontSize: 16,
    color: '#666',
    marginTop: 4,
  },
  profileButton: {
    padding: 8,
  },
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    gap: 12,
    marginBottom: 24,
  },
  roleText: {
    color: '#00D9FF',
    fontSize: 16,
    fontWeight: '600',
  },
  statsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 32,
  },
  statCard: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: '#1a1a2e',
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    gap: 8,
  },
  statCardHighlight: {
    borderWidth: 2,
    borderColor: '#FF6B6B',
  },
  statNumber: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#fff',
  },
  statLabel: {
    fontSize: 14,
    color: '#888',
  },
  menuContainer: {
    gap: 12,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a2e',
    padding: 16,
    borderRadius: 12,
    gap: 16,
  },
  menuItemText: {
    flex: 1,
    fontSize: 16,
    color: '#fff',
    fontWeight: '500',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    padding: 16,
    borderRadius: 12,
    gap: 16,
    marginTop: 8,
  },
  logoutButtonText: {
    flex: 1,
    fontSize: 16,
    color: '#FF6B6B',
    fontWeight: '500',
  },
});
