import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/src/contexts/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { storage } from '@/src/utils/storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface Session {
  session_id: string;
  title: string;
  description: string;
  location: string;
  date: string;
  time: string;
  presenters: string[];
  presenter_names: string[];
  created_at: string;
  status: 'scheduled' | 'completed' | 'cancelled';
}

export default function Sessions() {
  const router = useRouter();
  const { user } = useAuth();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    location: '',
    date: '',
    time: '',
  });

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const handleDeleteSession = async (session: Session) => {
  const confirmed =
    typeof window === 'undefined' ||
    window.confirm(
      `¿Eliminar la sesión "${session.title}"?\n\nEsta acción no se puede deshacer.`
    );

  if (!confirmed) return;

  try {
    const token = await storage.secureGet('session_token', null);
    if (!token) return;

    const response = await fetch(
      `${BACKEND_URL}/api/sessions/${session.session_id}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || 'No se pudo eliminar la sesión');
    }

    if (typeof window !== 'undefined') {
      window.alert('Sesión eliminada correctamente');
    } else {
      Alert.alert('Éxito', 'Sesión eliminada correctamente');
    }

    await fetchSessions();
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error al eliminar la sesión';

    if (typeof window !== 'undefined') {
      window.alert(message);
    } else {
      Alert.alert('Error', message);
    }
  }
};

  const fetchSessions = async () => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/sessions`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const data = await response.json();
        setSessions(data);
      }
    } catch (error) {
      console.error('Fetch sessions error:', error);
    }
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchSessions();
    setRefreshing(false);
  };
  const handleOpenEdit = (session: Session) => {
  setEditingSession(session);

  setFormData({
    title: session.title,
    description: session.description || '',
    location: session.location,
    date: session.date,
    time: session.time,
  });

  setShowCreateModal(true);
};

  const handleCreateSession = async () => {
    if (!formData.title || !formData.location || !formData.date || !formData.time) {
      Alert.alert('Error', 'Por favor completa todos los campos obligatorios');
      return;
    }

    setLoading(true);

    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        Alert.alert('Éxito', 'Sesión creada correctamente');
        setShowCreateModal(false);
        setFormData({
          title: '',
          description: '',
          location: '',
          date: '',
          time: '',
        });
        await fetchSessions();
      } else {
        const error = await response.json();
        Alert.alert('Error', error.detail || 'Error al crear sesión');
      }
    } catch (error) {
      console.error('Create session error:', error);
      Alert.alert('Error', 'Error de conexión');
    } finally {
      setLoading(false);
    }
  };
  const handleUpdateSession = async () => {
  if (!editingSession) return;

  if (!formData.title || !formData.location || !formData.date || !formData.time) {
    Alert.alert('Error', 'Por favor completa todos los campos obligatorios');
    return;
  }

  setLoading(true);
  const handleDeleteSession = async (session: Session) => {
  const confirmed =
    typeof window === 'undefined' ||
    window.confirm(
      `¿Eliminar la sesión "${session.title}"?\n\nEsta acción no se puede deshacer.`
    );

  if (!confirmed) return;

  try {
    const token = await storage.secureGet('session_token', null);
    if (!token) return;

    const response = await fetch(
      `${BACKEND_URL}/api/sessions/${session.session_id}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || 'No se pudo eliminar la sesión');
    }

    if (typeof window !== 'undefined') {
      window.alert('Sesión eliminada correctamente');
    } else {
      Alert.alert('Éxito', 'Sesión eliminada correctamente');
    }

    await fetchSessions();
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error al eliminar la sesión';

    if (typeof window !== 'undefined') {
      window.alert(message);
    } else {
      Alert.alert('Error', message);
    }
  }
};

  try {
    const token = await storage.secureGet('session_token', null);
    if (!token) return;

    const response = await fetch(
      `${BACKEND_URL}/api/sessions/${editingSession.session_id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...formData,
          presenters: editingSession.presenters || [],
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || 'Error al actualizar la sesión');
    }

    Alert.alert('Éxito', 'Sesión actualizada correctamente');

    setShowCreateModal(false);
    setEditingSession(null);

    setFormData({
      title: '',
      description: '',
      location: '',
      date: '',
      time: '',
    });

    await fetchSessions();
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error de conexión';

    Alert.alert('Error', message);
  } finally {
    setLoading(false);
  }
};

  const handleViewSession = (sessionId: string) => {
    router.push(`/session/${sessionId}` as any);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/dashboard');
  }
}}style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#00D9FF" />
        </TouchableOpacity>
        <Text style={styles.title}>Sesiones</Text>
        {isAdmin && (
          <TouchableOpacity
            onPress={() => {
             setEditingSession(null);

             setFormData({
               title: '',
               description: '',
               location: '',
               date: '',
               time: '',
             });

             setShowCreateModal(true);
            }}
            style={styles.addButton}
           >
            <Ionicons name="add-circle" size={32} color="#00D9FF" />
          </TouchableOpacity>
          
          
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#00D9FF" />
        }
      >
        {sessions.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="calendar-outline" size={64} color="#333" />
            <Text style={styles.emptyText}>No hay sesiones programadas</Text>
            {isAdmin && (
              <TouchableOpacity
                style={styles.createButton}
                onPress={() => setShowCreateModal(true)}
              >
                <Text style={styles.createButtonText}>Crear Sesión</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          sessions.map((session) => (
            <TouchableOpacity
              key={session.session_id}
              style={styles.sessionCard}
              onPress={() => handleViewSession(session.session_id)}
            >
              <View style={styles.sessionHeader}>
  <View style={{ flex: 1 }}>
    <View
      style={[
        styles.statusBadge,
        session.status === 'scheduled'
          ? styles.statusScheduled
          : session.status === 'completed'
          ? styles.statusCompleted
          : styles.statusCancelled,
      ]}
    >
      <Text style={styles.statusBadgeText}>
        {session.status === 'scheduled'
          ? 'Programada'
          : session.status === 'completed'
          ? 'Completada'
          : 'Cancelada'}
      </Text>
    </View>

    <Text style={styles.sessionTitle}>{session.title}</Text>
  </View>

  <Ionicons name="chevron-forward" size={24} color="#666" />
</View>

              <View style={styles.sessionInfo}>
                <View style={styles.infoRow}>
                  <Ionicons name="calendar" size={16} color="#00D9FF" />
                  <Text style={styles.infoText}>{session.date}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Ionicons name="time" size={16} color="#00D9FF" />
                  <Text style={styles.infoText}>{session.time}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Ionicons name="location" size={16} color="#00D9FF" />
                  <Text style={styles.infoText}>{session.location}</Text>
                </View>
              </View>

              {session.description && (
                <Text style={styles.sessionDescription} numberOfLines={2}>
                  {session.description}
                </Text>
              )}

              {session.presenter_names && session.presenter_names.length > 0 && (
                <View style={styles.presentersContainer}>
                  <Ionicons name="people" size={16} color="#888" />
                  <Text style={styles.presentersText}>
                    Expositores: {session.presenter_names.join(', ')}
                  </Text>
                </View>
              )}
              {isAdmin && (
  <TouchableOpacity
    style={styles.editButton}
    onPress={(e) => {
      e.stopPropagation();
      handleOpenEdit(session);
    }}
  >
    <Ionicons name="create-outline" size={18} color="#fff" />
    <Text style={styles.editButtonText}>Editar</Text>
  </TouchableOpacity>
)}
   {isAdmin && (
  <TouchableOpacity
    style={styles.deleteButton}
    onPress={(e) => {
      e.stopPropagation();
      handleDeleteSession(session);
    }}
  >
    <Ionicons name="trash-outline" size={18} color="#fff" />
    <Text style={styles.deleteButtonText}>Eliminar</Text>
  </TouchableOpacity>
)}

            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal
        visible={showCreateModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCreateModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
  {editingSession ? 'Editar Sesión' : 'Nueva Sesión'}
</Text>
              <TouchableOpacity 
               onPress={() => {
                setShowCreateModal(false);
                setEditingSession(null);
                }}>

                <Ionicons name="close" size={28} color="#666" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalForm}>
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Título *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej: Sesión 1 - Algoritmos"
                  placeholderTextColor="#666"
                  value={formData.title}
                  onChangeText={(text) => setFormData({ ...formData, title: text })}
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Descripción</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Descripción de la sesión..."
                  placeholderTextColor="#666"
                  value={formData.description}
                  onChangeText={(text) => setFormData({ ...formData, description: text })}
                  multiline
                  numberOfLines={3}
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Lugar *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej: Aula 301"
                  placeholderTextColor="#666"
                  value={formData.location}
                  onChangeText={(text) => setFormData({ ...formData, location: text })}
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Fecha * (YYYY-MM-DD)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="2024-01-15"
                  placeholderTextColor="#666"
                  value={formData.date}
                  onChangeText={(text) => setFormData({ ...formData, date: text })}
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Hora * (HH:MM)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="15:00"
                  placeholderTextColor="#666"
                  value={formData.time}
                  onChangeText={(text) => setFormData({ ...formData, time: text })}
                />
              </View>

              <View style={styles.infoBox}>
                <Ionicons name="information-circle" size={20} color="#00D9FF" />
                <Text style={styles.infoBoxText}>
                  Los presentadores se asignarán automáticamente según la rotación.
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.submitButton, loading && styles.submitButtonDisabled]}
                onPress={editingSession ? handleUpdateSession : handleCreateSession}
                disabled={loading}
              >
                <Text style={styles.submitButtonText}>
  {loading
    ? 'Guardando...'
    : editingSession
    ? 'Guardar cambios'
    : 'Crear sesión'}
</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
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
    justifyContent: 'space-between',
    padding: 24,
    paddingBottom: 16,
  },
  backButton: {
    padding: 8,
  },
  title: {
    flex: 1,
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginLeft: 8,
  },
  addButton: {
    padding: 8,
  },
  scrollContent: {
    padding: 24,
    paddingTop: 0,
  },
  sessionCard: {
  backgroundColor: '#151826',
  borderRadius: 20,
  padding: 20,
  marginBottom: 18,
  borderWidth: 1,
  borderColor: '#262C40',
},
  sessionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sessionTitle: {
  fontSize: 20,
  fontWeight: '700',
  color: '#F8FAFC',
  marginTop: 2,
},
  sessionInfo: {
    gap: 8,
    marginBottom: 8,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoText: {
  color: '#CBD5E1',
  fontSize: 14,
},
  sessionDescription: {
  color: '#94A3B8',
  fontSize: 14,
  lineHeight: 22,
  marginTop: 10,
},
  presentersContainer: {
  flexDirection: 'row',
  alignItems: 'center',
  backgroundColor: 'rgba(59,130,246,0.12)',
  borderRadius: 12,
  padding: 12,
  gap: 8,
  marginTop: 14,
},

presentersText: {
  color: '#60A5FA',
  fontSize: 14,
  flex: 1,
},
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    color: '#666',
    fontSize: 16,
    marginTop: 16,
    marginBottom: 24,
  },
  createButton: {
    backgroundColor: '#00D9FF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  createButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1a1a2e',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 24,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  modalForm: {
    padding: 24,
  },
  inputContainer: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#333',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: '#fff',
    fontSize: 16,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  infoBox: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    padding: 12,
    borderRadius: 8,
    gap: 8,
    marginBottom: 16,
  },
  infoBoxText: {
    flex: 1,
    color: '#aaa',
    fontSize: 14,
  },
  submitButton: {
    backgroundColor: '#00D9FF',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 16,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  statusBadge: {
  alignSelf: 'flex-start',
  paddingHorizontal: 12,
  paddingVertical: 6,
  borderRadius: 999,
  marginBottom: 10,
},

statusScheduled: {
  backgroundColor: '#10B981',
},

statusCompleted: {
  backgroundColor: '#6366F1',
},

statusCancelled: {
  backgroundColor: '#EF4444',
},

statusBadgeText: {
  color: '#fff',
  fontSize: 11,
  fontWeight: '700',
  letterSpacing: 0.6,
  textTransform: 'uppercase',
},
editButton: {
  marginTop: 14,
  backgroundColor: '#F59E0B',
  borderRadius: 14,
  paddingVertical: 12,
  flexDirection: 'row',
  justifyContent: 'center',
  alignItems: 'center',
  gap: 8,
},

editButtonText: {
  color: '#fff',
  fontSize: 15,
  fontWeight: '700',
},
deleteButton: {
  marginTop: 10,
  backgroundColor: '#DC2626',
  borderRadius: 14,
  paddingVertical: 12,
  flexDirection: 'row',
  justifyContent: 'center',
  alignItems: 'center',
  gap: 8,
},

deleteButtonText: {
  color: '#fff',
  fontSize: 15,
  fontWeight: '700',
},
});