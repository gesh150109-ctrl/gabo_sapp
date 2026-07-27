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

interface Poll {
  poll_id: string;
  title: string;
  description: string;
  options: string[];
  poll_type: string;
  vote_counts: number[];
  total_votes: number;
  user_voted: boolean;
  user_vote_option?: number;
  created_at: string;
  ends_at?: string | null;
}

export default function Polls() {
  const router = useRouter();
  const { user } = useAuth();
  const [polls, setPolls] = useState<Poll[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pollType, setPollType] = useState<'yes_no_abstention' | 'custom'>('yes_no_abstention');
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    options: [''],
  });

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const fetchPolls = async () => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/polls`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const data = await response.json();
        setPolls(data);
      }
    } catch (error) {
      console.error('Fetch polls error:', error);
    }
  };

  useEffect(() => {
    fetchPolls();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchPolls();
    setRefreshing(false);
  };

  const handleAddOption = () => {
    setFormData({ ...formData, options: [...formData.options, ''] });
  };

  const handleRemoveOption = (index: number) => {
    const newOptions = formData.options.filter((_, i) => i !== index);
    setFormData({ ...formData, options: newOptions });
  };

  const handleUpdateOption = (index: number, value: string) => {
    const newOptions = [...formData.options];
    newOptions[index] = value;
    setFormData({ ...formData, options: newOptions });
  };

  const handleCreatePoll = async () => {
    if (!formData.title) {
      Alert.alert('Error', 'Por favor ingresa un título');
      return;
    }

    let options = [];
    if (pollType === 'yes_no_abstention') {
      options = ['Sí', 'No', 'Abstención'];
    } else {
      options = formData.options.filter((opt) => opt.trim() !== '');
      if (options.length < 2) {
        Alert.alert('Error', 'Debes agregar al menos 2 opciones');
        return;
      }
    }

    setLoading(true);

    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/polls`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: formData.title,
          description: formData.description,
          options,
          poll_type: pollType,
        }),
      });

      if (response.ok) {
        Alert.alert('Éxito', 'Votación creada correctamente');
        setShowCreateModal(false);
        setPollType('yes_no_abstention');
        setFormData({
          title: '',
          description: '',
          options: [''],
        });
        await fetchPolls();
      } else {
        const error = await response.json();
        Alert.alert('Error', error.detail || 'Error al crear votación');
      }
    } catch (error) {
      console.error('Create poll error:', error);
      Alert.alert('Error', 'Error de conexión');
    } finally {
      setLoading(false);
    }
  };

  const handleVote = async (pollId: string, optionIndex: number) => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/poll-votes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          poll_id: pollId,
          option_index: optionIndex,
        }),
      });

      if (response.ok) {
        await fetchPolls();
      } else {
        const error = await response.json();
        Alert.alert('Error', error.detail || 'Error al votar');
      }
    } catch (error) {
      console.error('Vote error:', error);
      Alert.alert('Error', 'Error de conexión');
    }
  };
  const handleClosePoll = async (
  pollId: string,
  pollTitle: string
) => {
  const confirmed =
    typeof window === 'undefined' ||
    window.confirm(
      `¿Estás seguro de que deseas cerrar la votación "${pollTitle}"? Después de cerrarla nadie podrá votar.`
    );

  if (!confirmed) return;

  try {
    const token = await storage.secureGet('session_token', null);
    if (!token) return;

    const response = await fetch(
      `${BACKEND_URL}/api/polls/${pollId}/close`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (response.ok) {
      const message = 'Votación cerrada correctamente';

      if (typeof window !== 'undefined') {
        window.alert(message);
      } else {
        Alert.alert('Éxito', message);
      }

      await fetchPolls();
    } else {
      const error = await response.json();
      const message =
        error.detail || 'No se pudo cerrar la votación';

      if (typeof window !== 'undefined') {
        window.alert(message);
      } else {
        Alert.alert('Error', message);
      }
    }
  } catch (error) {
    console.error('Close poll error:', error);

    if (typeof window !== 'undefined') {
      window.alert('Error de conexión');
    } else {
      Alert.alert('Error', 'Error de conexión');
    }
  }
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
}} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#00D9FF" />
        </TouchableOpacity>
        <Text style={styles.title}>Votaciones</Text>
        {isAdmin && (
          <TouchableOpacity
            onPress={() => setShowCreateModal(true)}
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
        {polls.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="bar-chart-outline" size={64} color="#333" />
            <Text style={styles.emptyText}>No hay votaciones activas</Text>
          </View>
        ) : (
          polls.map((poll) => {
           const isClosed =
           Boolean(poll.ends_at) &&
            new Date(poll.ends_at as string).getTime() <= Date.now();

          return(
            <View key={poll.poll_id} style={styles.pollCard}>
              <Text style={styles.pollTitle}>{poll.title}</Text>
              {isClosed && (
  <View
    style={{
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(244, 67, 54, 0.15)',
      borderWidth: 1,
      borderColor: '#F44336',
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 5,
      marginTop: 8,
      marginBottom: 6,
      gap: 5,
    }}
  >
    <Ionicons name="lock-closed" size={14} color="#F44336" />
    <Text
      style={{
        color: '#F44336',
        fontSize: 12,
        fontWeight: 'bold',
      }}
    >
      Votación cerrada
    </Text>
  </View>
)}
              {poll.description && (
                <Text style={styles.pollDescription}>{poll.description}</Text>
              )}

              <View style={styles.optionsContainer}>
                {poll.options.map((option, index) => {
                  const voteCount = poll.vote_counts[index] || 0;
                  const percentage = poll.total_votes > 0 ? (voteCount / poll.total_votes) * 100 : 0;
                  const isSelected = poll.user_vote_option === index;

                  return (
                   <TouchableOpacity
  key={index}
  style={[
    styles.optionButton,
    isSelected && styles.optionButtonSelected,
    isClosed && { opacity: 0.65 },
  ]}
  disabled={isClosed}
  onPress={() => {
    if (!isClosed) {
      handleVote(poll.poll_id, index);
    }
  }}
>
                    
                      <View style={styles.optionContent}>
                        <View style={styles.optionLeft}>
                          {isSelected && (
                            <Ionicons name="checkmark-circle" size={20} color="#00D9FF" />
                          )}
                          <Text
                            style={[
                              styles.optionText,
                              isSelected && styles.optionTextSelected,
                            ]}
                          >
                            {option}
                          </Text>
                        </View>
                        <Text style={styles.optionVotes}>
                          {voteCount} ({percentage.toFixed(0)}%)
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.progressBar,
                          { width: `${percentage}%` },
                          isSelected && styles.progressBarSelected,
                        ]}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.pollFooter}>
                <View style={styles.totalVotes}>
                  <Ionicons name="people" size={16} color="#888" />
                  <Text style={styles.totalVotesText}>
                    {poll.total_votes} {poll.total_votes === 1 ? 'voto' : 'votos'}
                  </Text>
                </View>
                {poll.user_voted && (
                  <View style={styles.votedBadge}>
                    <Ionicons name="checkmark" size={14} color="#4CAF50" />
                    <Text style={styles.votedText}>Ya votaste</Text>
                  </View>
                )}
                {isAdmin && !isClosed && (
  <TouchableOpacity
    onPress={() => handleClosePoll(poll.poll_id, poll.title)}
    style={{
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(244, 67, 54, 0.15)',
      borderWidth: 1,
      borderColor: '#F44336',
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 7,
      gap: 5,
    }}
  >
    <Ionicons
      name="lock-closed-outline"
      size={16}
      color="#F44336"
    />
    <Text
      style={{
        color: '#F44336',
        fontSize: 12,
        fontWeight: 'bold',
      }}
    >
      Cerrar votación
    </Text>
  </TouchableOpacity>
)}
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
              <Text style={styles.modalTitle}>Nueva Votación</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <Ionicons name="close" size={28} color="#666" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalForm}>
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Título *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej: ¿Apruebas esta propuesta?"
                  placeholderTextColor="#666"
                  value={formData.title}
                  onChangeText={(text) => setFormData({ ...formData, title: text })}
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Descripción</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Descripción de la votación..."
                  placeholderTextColor="#666"
                  value={formData.description}
                  onChangeText={(text) => setFormData({ ...formData, description: text })}
                  multiline
                  numberOfLines={2}
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Tipo de Votación</Text>
                <View style={styles.pollTypeButtons}>
                  <TouchableOpacity
                    style={[
                      styles.pollTypeButton,
                      pollType === 'yes_no_abstention' && styles.pollTypeButtonActive,
                    ]}
                    onPress={() => setPollType('yes_no_abstention')}
                  >
                    <Text
                      style={[
                        styles.pollTypeButtonText,
                        pollType === 'yes_no_abstention' && styles.pollTypeButtonTextActive,
                      ]}
                    >
                      Sí / No / Abstención
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.pollTypeButton,
                      pollType === 'custom' && styles.pollTypeButtonActive,
                    ]}
                    onPress={() => setPollType('custom')}
                  >
                    <Text
                      style={[
                        styles.pollTypeButtonText,
                        pollType === 'custom' && styles.pollTypeButtonTextActive,
                      ]}
                    >
                      Personalizada
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {pollType === 'custom' && (
                <View style={styles.inputContainer}>
                  <Text style={styles.label}>Opciones *</Text>
                  {formData.options.map((option, index) => (
                    <View key={index} style={styles.optionInputRow}>
                      <TextInput
                        style={[styles.input, styles.optionInput]}
                        placeholder={`Opción ${index + 1}`}
                        placeholderTextColor="#666"
                        value={option}
                        onChangeText={(text) => handleUpdateOption(index, text)}
                      />
                      {formData.options.length > 1 && (
                        <TouchableOpacity
                          onPress={() => handleRemoveOption(index)}
                          style={styles.removeOptionButton}
                        >
                          <Ionicons name="trash" size={20} color="#FF6B6B" />
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}
                  <TouchableOpacity
                    style={styles.addOptionButton}
                    onPress={handleAddOption}
                  >
                    <Ionicons name="add" size={20} color="#00D9FF" />
                    <Text style={styles.addOptionText}>Agregar Opción</Text>
                  </TouchableOpacity>
                </View>
              )}

              <TouchableOpacity
                style={[styles.submitButton, loading && styles.submitButtonDisabled]}
                onPress={handleCreatePoll}
                disabled={loading}
              >
                <Text style={styles.submitButtonText}>
                  {loading ? 'Creando...' : 'Crear Votación'}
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
  pollCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  pollTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 8,
  },
  pollDescription: {
    color: '#888',
    fontSize: 14,
    marginBottom: 16,
    lineHeight: 20,
  },
  optionsContainer: {
    gap: 12,
    marginBottom: 16,
  },
  optionButton: {
    backgroundColor: '#0a0a0a',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#333',
    overflow: 'hidden',
  },
  optionButtonSelected: {
    borderColor: '#00D9FF',
  },
  optionContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    zIndex: 1,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  optionText: {
    color: '#fff',
    fontSize: 16,
  },
  optionTextSelected: {
    fontWeight: '600',
  },
  optionVotes: {
    color: '#888',
    fontSize: 14,
    fontWeight: '600',
  },
  progressBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    borderRadius: 12,
  },
  progressBarSelected: {
    backgroundColor: 'rgba(0, 217, 255, 0.2)',
  },
  pollFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalVotes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  totalVotesText: {
    color: '#888',
    fontSize: 14,
  },
  votedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  votedText: {
    color: '#4CAF50',
    fontSize: 12,
    fontWeight: '600',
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
    minHeight: 60,
    textAlignVertical: 'top',
  },
  pollTypeButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  pollTypeButton: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#333',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  pollTypeButtonActive: {
    backgroundColor: '#00D9FF',
    borderColor: '#00D9FF',
  },
  pollTypeButtonText: {
    color: '#888',
    fontSize: 14,
    fontWeight: '600',
  },
  pollTypeButtonTextActive: {
    color: '#fff',
  },
  optionInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  optionInput: {
    flex: 1,
  },
  removeOptionButton: {
    padding: 8,
  },
  addOptionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#00D9FF',
    borderRadius: 8,
    borderStyle: 'dashed',
  },
  addOptionText: {
    color: '#00D9FF',
    fontSize: 14,
    fontWeight: '600',
  },
  submitButton: {
    backgroundColor: '#00D9FF',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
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