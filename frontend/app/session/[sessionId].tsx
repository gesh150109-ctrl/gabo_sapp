import { useEffect, useState } from 'react';
import {
  Alert,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { storage } from '@/src/utils/storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface SessionDetail {
  session_id: string;
  title: string;
  description: string;
  location: string;
  date: string;
  time: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  presenter_names: string[];
  materials: {
    material_id: string;
    filename: string;
  }[];
}

export default function SessionDetailScreen() {
  const router = useRouter();
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const handleCompleteSession = async () => {
  if (!session) return;

  const confirmed =
    typeof window === 'undefined' ||
    window.confirm(
      `¿Marcar la sesión "${session.title}" como completada?`
    );

  if (!confirmed) return;

  try {
    const token = await storage.secureGet('session_token', null);

    if (!token) return;

    const response = await fetch(
      `${BACKEND_URL}/api/sessions/${session.session_id}/complete`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || 'No se pudo completar la sesión');
    }

    setSession((current) =>
      current
        ? {
            ...current,
            status: 'completed',
          }
        : current
    );

    if (typeof window !== 'undefined') {
      window.alert('Sesión marcada como completada');
    } else {
      Alert.alert('Éxito', 'Sesión marcada como completada');
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error al completar la sesión';

    if (typeof window !== 'undefined') {
      window.alert(message);
    } else {
      Alert.alert('Error', message);
    }
  }
};
  const handleCancelSession = async () => {
  if (!session) return;

  const confirmed =
    typeof window === 'undefined' ||
    window.confirm(
      `¿Cancelar la sesión "${session.title}"?\n\nEsta acción impedirá registrar asistencia.`
    );

  if (!confirmed) return;

  try {
    const token = await storage.secureGet('session_token', null);

    if (!token) return;

    const response = await fetch(
      `${BACKEND_URL}/api/sessions/${session.session_id}/cancel`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || 'No se pudo cancelar la sesión');
    }

    setSession((current) =>
      current
        ? {
            ...current,
            status: 'cancelled',
          }
        : current
    );

    if (typeof window !== 'undefined') {
      window.alert('Sesión cancelada correctamente');
    } else {
      Alert.alert('Éxito', 'Sesión cancelada correctamente');
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error al cancelar la sesión';

    if (typeof window !== 'undefined') {
      window.alert(message);
    } else {
      Alert.alert('Error', message);
    }
  }
};

  useEffect(() => {
    const fetchSession = async () => {
      try {
        const token = await storage.secureGet('session_token', null);
        if (!token || !sessionId) return;

        const response = await fetch(
          `${BACKEND_URL}/api/sessions/${sessionId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.ok) {
          const data = await response.json();
          setSession(data);
        }
      } catch (error) {
        console.error('Fetch session detail error:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchSession();
  }, [sessionId]);
    if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator
          size="large"
          color="#00D9FF"
          style={{ flex: 1 }}
        />
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.errorText}>No se encontró la sesión.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/sessions');
            }
          }}
        >
          <Ionicons name="arrow-back" size={24} color="#00D9FF" />
        </TouchableOpacity>

        <Text style={styles.title}>Detalle de sesión</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sessionTitle}>{session.title}</Text>

        <Text style={styles.label}>Fecha</Text>
        <Text style={styles.value}>
          {session.date} - {session.time}
        </Text>

        <Text style={styles.label}>Lugar</Text>
        <Text style={styles.value}>{session.location}</Text>

        <Text style={styles.label}>Descripción</Text>
        <Text style={styles.value}>
          {session.description || 'Sin descripción'}
        </Text>
                <Text style={styles.label}>Expositores</Text>

        {session.presenter_names.length > 0 ? (
          session.presenter_names.map((name) => (
            <View key={name} style={styles.presenterRow}>
              <Ionicons name="person" size={18} color="#00D9FF" />
              <Text style={styles.presenterName}>{name}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.value}>Sin expositores asignados</Text>
        )}

        <Text style={styles.label}>Materiales</Text>

        {session.materials.length > 0 ? (
          session.materials.map((material) => (
            <View key={material.material_id} style={styles.materialRow}>
              <Ionicons name="document-attach" size={18} color="#00D9FF" />
              <Text style={styles.materialName}>{material.filename}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.value}>No hay materiales para esta sesión</Text>
        )}
                <TouchableOpacity
          style={styles.attendanceButton}
          onPress={() =>
            router.push(`/session/${session.session_id}/attendance` as any)
          }
        >
          <Ionicons name="people" size={22} color="#fff" />
          <Text style={styles.attendanceButtonText}>Ver asistencia</Text>
        </TouchableOpacity>
        {session.status === 'scheduled' && (
  <TouchableOpacity
    style={styles.completeButton}
    onPress={handleCompleteSession}
  >
    <Ionicons name="checkmark-circle-outline" size={22} color="#fff" />
    <Text style={styles.completeButtonText}>Marcar como completada</Text>
  </TouchableOpacity>
)}
        {session.status === 'scheduled' && (
  <TouchableOpacity
    style={styles.cancelButton}
    onPress={handleCancelSession}
  >
    <Ionicons name="close-circle-outline" size={22} color="#fff" />
    <Text style={styles.cancelButtonText}>Cancelar sesión</Text>
  </TouchableOpacity>
)}
      </ScrollView>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 24,
    gap: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
  },
  content: {
    padding: 24,
    paddingTop: 0,
  },
  sessionTitle: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#00D9FF',
    marginBottom: 24,
  },
  label: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#888',
    marginTop: 18,
    marginBottom: 6,
  },
  value: {
    fontSize: 16,
    color: '#fff',
    lineHeight: 24,
  },
  presenterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  presenterName: {
    fontSize: 16,
    color: '#fff',
  },
  materialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#1a1a2e',
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
  },
  materialName: {
    flex: 1,
    fontSize: 15,
    color: '#fff',
  },
    attendanceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#00A6C7',
    padding: 14,
    borderRadius: 10,
    marginTop: 28,
  },
  attendanceButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  errorText: {
    color: '#fff',
    textAlign: 'center',
    marginTop: 60,
    fontSize: 16,
  },
  cancelButton: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  backgroundColor: '#D32F2F',
  paddingVertical: 14,
  borderRadius: 10,
  marginTop: 12,
},

cancelButtonText: {
  color: '#fff',
  fontSize: 16,
  fontWeight: 'bold',
  
},
completeButton: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  backgroundColor: '#1565C0',
  paddingVertical: 14,
  borderRadius: 10,
  marginTop: 12,
},

completeButtonText: {
  color: '#fff',
  fontSize: 16,
  fontWeight: 'bold',
},
});