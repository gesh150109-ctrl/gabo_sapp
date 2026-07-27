import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Platform,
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

interface Announcement {
  announcement_id: string;
  title: string;
  content: string;
  priority: string;
  created_by: string;
  created_by_name: string;
  created_at: string;
}

const PRIORITY_CONFIG = {
  normal: { color: '#00D9FF', icon: 'megaphone', label: 'Normal', bgColor: 'rgba(0, 217, 255, 0.1)' },
  important: { color: '#FF9800', icon: 'warning', label: 'Importante', bgColor: 'rgba(255, 152, 0, 0.1)' },
  urgent: { color: '#FF6B6B', icon: 'alert-circle', label: 'Urgente', bgColor: 'rgba(255, 107, 107, 0.1)' },
};

export default function Announcements() {
  const router = useRouter();
  const { user } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    content: '',
    priority: 'normal' as 'normal' | 'important' | 'urgent',
  });

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const fetchAnnouncements = async () => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/announcements`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const data = await response.json();
        setAnnouncements(data);
      }
    } catch (error) {
      console.error('Fetch announcements error:', error);
    }
  };

  useEffect(() => {
    fetchAnnouncements();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAnnouncements();
    setRefreshing(false);
  };

  const handleCreate = async () => {
    if (!formData.title.trim() || !formData.content.trim()) {
      Alert.alert('Error', 'Por favor completa el título y el contenido');
      return;
    }

    setLoading(true);

    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/announcements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        Alert.alert('Éxito', 'Comunicado enviado. Todos los miembros recibirán una notificación.');
        setShowCreateModal(false);
        setFormData({ title: '', content: '', priority: 'normal' });
        await fetchAnnouncements();
      } else {
        const error = await response.json();
        Alert.alert('Error', error.detail || 'Error al crear comunicado');
      }
    } catch (error) {
      console.error('Create announcement error:', error);
      Alert.alert('Error', 'Error de conexión');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (
  announcementId: string,
  title: string
) => {
  let confirmed = true;

  if (Platform.OS === 'web') {
    confirmed = window.confirm(
      `¿Estás seguro que deseas eliminar "${title}"?`
    );
  } else {
    Alert.alert(
      'Eliminar Comunicado',
      `¿Estás seguro que deseas eliminar "${title}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => {
            void deleteAnnouncement(announcementId);
          },
        },
      ]
    );

    return;
  }

  if (confirmed) {
    await deleteAnnouncement(announcementId);
  }
};

const deleteAnnouncement = async (announcementId: string) => {
  try {
    const token = await storage.secureGet('session_token', null);

    if (!token) {
      if (Platform.OS === 'web') {
        window.alert('No se encontró una sesión activa.');
      } else {
        Alert.alert('Error', 'No se encontró una sesión activa.');
      }

      return;
    }

    const response = await fetch(
      `${BACKEND_URL}/api/announcements/${announcementId}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (response.ok) {
      await fetchAnnouncements();
      return;
    }

    let message = 'Error al eliminar comunicado';

    try {
      const error = await response.json();
      message = error.detail || message;
    } catch {
      // El servidor no devolvió JSON.
    }

    if (Platform.OS === 'web') {
      window.alert(message);
    } else {
      Alert.alert('Error', message);
    }
  } catch (error) {
    console.error('Delete error:', error);

    if (Platform.OS === 'web') {
      window.alert('Error de conexión');
    } else {
      Alert.alert('Error', 'Error de conexión');
    }
  }
};

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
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
}} style={styles.backButton} testID="announcements-back-button">
          <Ionicons name="arrow-back" size={24} color="#00D9FF" />
        </TouchableOpacity>
        <Text style={styles.title}>Comunicados</Text>
        {isAdmin && (
          <TouchableOpacity
            onPress={() => setShowCreateModal(true)}
            style={styles.addButton}
            testID="create-announcement-button"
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
        {announcements.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="megaphone-outline" size={64} color="#333" />
            <Text style={styles.emptyText}>No hay comunicados</Text>
            <Text style={styles.emptySubText}>
              {isAdmin
                ? 'Los comunicados que crees aparecerán aquí'
                : 'Los administradores enviarán comunicados aquí'}
            </Text>
          </View>
        ) : (
          announcements.map((announcement) => {
            const config = PRIORITY_CONFIG[announcement.priority as keyof typeof PRIORITY_CONFIG] || PRIORITY_CONFIG.normal;

            return (
              <View
                key={announcement.announcement_id}
                style={[styles.announcementCard, { borderLeftColor: config.color }]}
                testID={`announcement-${announcement.announcement_id}`}
              >
                <View style={styles.announcementHeader}>
                  <View style={[styles.priorityBadge, { backgroundColor: config.bgColor }]}>
                    <Ionicons name={config.icon as any} size={14} color={config.color} />
                    <Text style={[styles.priorityText, { color: config.color }]}>
                      {config.label}
                    </Text>
                  </View>

                  {isAdmin && (
                    <TouchableOpacity
                      onPress={() => handleDelete(announcement.announcement_id, announcement.title)}
                      style={styles.deleteButton}
                      testID={`delete-announcement-${announcement.announcement_id}`}
                    >
                      <Ionicons name="trash-outline" size={20} color="#FF6B6B" />
                    </TouchableOpacity>
                  )}
                </View>

                <Text style={styles.announcementTitle}>{announcement.title}</Text>
                <Text style={styles.announcementContent}>{announcement.content}</Text>

                <View style={styles.announcementFooter}>
                  <View style={styles.footerItem}>
                    <Ionicons name="person" size={14} color="#666" />
                    <Text style={styles.footerText}>{announcement.created_by_name}</Text>
                  </View>
                  <View style={styles.footerItem}>
                    <Ionicons name="time" size={14} color="#666" />
                    <Text style={styles.footerText}>{formatDate(announcement.created_at)}</Text>
                  </View>
                </View>
              </View>
            );
          })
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
              <Text style={styles.modalTitle}>Nuevo Comunicado</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)} testID="close-create-modal">
                <Ionicons name="close" size={28} color="#666" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalForm}>
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Prioridad</Text>
                <View style={styles.priorityButtons}>
                  {(['normal', 'important', 'urgent'] as const).map((priority) => {
                    const config = PRIORITY_CONFIG[priority];
                    const isSelected = formData.priority === priority;
                    return (
                      <TouchableOpacity
                        key={priority}
                        style={[
                          styles.priorityButton,
                          isSelected && { backgroundColor: config.color, borderColor: config.color },
                        ]}
                        onPress={() => setFormData({ ...formData, priority })}
                        testID={`priority-${priority}`}
                      >
                        <Ionicons
                          name={config.icon as any}
                          size={16}
                          color={isSelected ? '#fff' : config.color}
                        />
                        <Text
                          style={[
                            styles.priorityButtonText,
                            { color: isSelected ? '#fff' : config.color },
                          ]}
                        >
                          {config.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Título *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej: Cambio de horario para la próxima sesión"
                  placeholderTextColor="#666"
                  value={formData.title}
                  onChangeText={(text) => setFormData({ ...formData, title: text })}
                  testID="announcement-title-input"
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Contenido *</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Escribe el mensaje completo del comunicado..."
                  placeholderTextColor="#666"
                  value={formData.content}
                  onChangeText={(text) => setFormData({ ...formData, content: text })}
                  multiline
                  numberOfLines={6}
                  testID="announcement-content-input"
                />
              </View>

              <View style={styles.infoBox}>
                <Ionicons name="notifications" size={20} color="#00D9FF" />
                <Text style={styles.infoBoxText}>
                  Todos los miembros activos recibirán una notificación push cuando publiques este comunicado.
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.submitButton, loading && styles.submitButtonDisabled]}
                onPress={handleCreate}
                disabled={loading}
                testID="submit-announcement-button"
              >
                <Ionicons name="send" size={20} color="#fff" />
                <Text style={styles.submitButtonText}>
                  {loading ? 'Enviando...' : 'Enviar Comunicado'}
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
  announcementCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderLeftWidth: 4,
  },
  announcementHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  priorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  priorityText: {
    fontSize: 12,
    fontWeight: '600',
  },
  deleteButton: {
    padding: 4,
  },
  announcementTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 8,
  },
  announcementContent: {
    fontSize: 15,
    color: '#ddd',
    lineHeight: 22,
    marginBottom: 16,
  },
  announcementFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  footerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerText: {
    color: '#666',
    fontSize: 12,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
  },
  emptyText: {
    color: '#666',
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
  },
  emptySubText: {
    color: '#555',
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 40,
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
  priorityButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333',
    backgroundColor: '#0a0a0a',
  },
  priorityButtonText: {
    fontSize: 13,
    fontWeight: '600',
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
    minHeight: 120,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#00D9FF',
    paddingVertical: 16,
    borderRadius: 12,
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
});
