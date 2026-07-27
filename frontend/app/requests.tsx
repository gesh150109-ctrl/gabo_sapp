import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Alert,
  Modal,
  TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { storage } from '@/src/utils/storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface Request {
  request_id: string;
  full_name: string;
  email: string;
  university_code: string;
  phone_number: string;
  status: string;
  created_at: string;
  vote_counts?: {
    yes: number;
    no: number;
    abstention: number;
  };
  total_votes?: number;
}

export default function Requests() {
  const router = useRouter();
  const [requests, setRequests] = useState<Request[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<Request | null>(null);
  const [showDecisionModal, setShowDecisionModal] = useState(false);
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [rejectionReason, setRejectionReason] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchRequests = async () => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/requests`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const data = await response.json();
        setRequests(data);
      }
    } catch (error) {
      console.error('Fetch requests error:', error);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchRequests();
    setRefreshing(false);
  };

  const handleDecide = (request: Request, dec: 'approved' | 'rejected') => {
    setSelectedRequest(request);
    setDecision(dec);
    setRejectionReason('');
    setShowDecisionModal(true);
  };

  const submitDecision = async () => {
    if (!selectedRequest) return;

    if (decision === 'rejected' && !rejectionReason.trim()) {
      Alert.alert('Error', 'Por favor ingresa una razón para el rechazo');
      return;
    }

    setLoading(true);

    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(
        `${BACKEND_URL}/api/requests/${selectedRequest.request_id}/decide`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            decision,
            rejection_reason: decision === 'rejected' ? rejectionReason : undefined,
          }),
        }
      );

      if (response.ok) {
        Alert.alert(
          'Éxito',
          `Solicitud ${decision === 'approved' ? 'aprobada' : 'rechazada'} correctamente`
        );
        setShowDecisionModal(false);
        setSelectedRequest(null);
        await fetchRequests();
      } else {
        const error = await response.json();
        Alert.alert('Error', error.detail || 'Error al procesar la solicitud');
      }
    } catch (error) {
      console.error('Decision error:', error);
      Alert.alert('Error', 'Error de conexión');
    } finally {
      setLoading(false);
    }
  };

  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const processedRequests = requests.filter((r) => r.status !== 'pending');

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
        <Text style={styles.title}>Solicitudes</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#00D9FF" />
        }
      >
        {pendingRequests.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Pendientes ({pendingRequests.length})</Text>
            {pendingRequests.map((request) => (
              <View key={request.request_id} style={styles.requestCard}>
                <View style={styles.requestHeader}>
                  <Text style={styles.requestName}>{request.full_name}</Text>
                  <View style={styles.statusBadge}>
                    <Text style={styles.statusText}>PENDIENTE</Text>
                  </View>
                </View>

                <View style={styles.requestInfo}>
                  <View style={styles.infoRow}>
                    <Ionicons name="mail" size={16} color="#888" />
                    <Text style={styles.infoText}>{request.email}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Ionicons name="school" size={16} color="#888" />
                    <Text style={styles.infoText}>{request.university_code}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Ionicons name="call" size={16} color="#888" />
                    <Text style={styles.infoText}>{request.phone_number}</Text>
                  </View>
                </View>

                {request.vote_counts && (
                  <View style={styles.votesContainer}>
                    <Text style={styles.votesTitle}>Votos ({request.total_votes || 0}):</Text>
                    <View style={styles.votesRow}>
                      <View style={styles.voteItem}>
                        <Ionicons name="checkmark-circle" size={20} color="#4CAF50" />
                        <Text style={styles.voteText}>{request.vote_counts.yes}</Text>
                      </View>
                      <View style={styles.voteItem}>
                        <Ionicons name="close-circle" size={20} color="#FF6B6B" />
                        <Text style={styles.voteText}>{request.vote_counts.no}</Text>
                      </View>
                      <View style={styles.voteItem}>
                        <Ionicons name="remove-circle" size={20} color="#888" />
                        <Text style={styles.voteText}>{request.vote_counts.abstention}</Text>
                      </View>
                    </View>
                  </View>
                )}

                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    style={styles.approveButton}
                    onPress={() => handleDecide(request, 'approved')}
                  >
                    <Ionicons name="checkmark" size={20} color="#fff" />
                    <Text style={styles.approveButtonText}>Aprobar</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.rejectButton}
                    onPress={() => handleDecide(request, 'rejected')}
                  >
                    <Ionicons name="close" size={20} color="#fff" />
                    <Text style={styles.rejectButtonText}>Rechazar</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </>
        )}

        {processedRequests.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Procesadas</Text>
            {processedRequests.map((request) => (
              <View key={request.request_id} style={styles.requestCard}>
                <View style={styles.requestHeader}>
                  <Text style={styles.requestName}>{request.full_name}</Text>
                  <View
                    style={[
                      styles.statusBadge,
                      request.status === 'approved' ? styles.approvedBadge : styles.rejectedBadge,
                    ]}
                  >
                    <Text style={styles.statusText}>
                      {request.status === 'approved' ? 'APROBADA' : 'RECHAZADA'}
                    </Text>
                  </View>
                </View>

                <View style={styles.requestInfo}>
                  <View style={styles.infoRow}>
                    <Ionicons name="mail" size={16} color="#888" />
                    <Text style={styles.infoText}>{request.email}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Ionicons name="school" size={16} color="#888" />
                    <Text style={styles.infoText}>{request.university_code}</Text>
                  </View>
                </View>
              </View>
            ))}
          </>
        )}

        {requests.length === 0 && (
          <View style={styles.emptyState}>
            <Ionicons name="mail-open" size={64} color="#333" />
            <Text style={styles.emptyText}>No hay solicitudes</Text>
          </View>
        )}
      </ScrollView>

      <Modal
        visible={showDecisionModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDecisionModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {decision === 'approved' ? 'Aprobar' : 'Rechazar'} Solicitud
            </Text>

            {selectedRequest && (
              <Text style={styles.modalSubtitle}>{selectedRequest.full_name}</Text>
            )}

            {decision === 'rejected' && (
              <TextInput
                style={styles.modalInput}
                placeholder="Razón del rechazo..."
                placeholderTextColor="#666"
                value={rejectionReason}
                onChangeText={setRejectionReason}
                multiline
                numberOfLines={3}
              />
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setShowDecisionModal(false)}
              >
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.modalConfirmButton,
                  decision === 'rejected' && styles.modalRejectButton,
                  loading && styles.modalButtonDisabled,
                ]}
                onPress={submitDecision}
                disabled={loading}
              >
                <Text style={styles.modalConfirmText}>
                  {loading ? 'Procesando...' : decision === 'approved' ? 'Aprobar' : 'Rechazar'}
                </Text>
              </TouchableOpacity>
            </View>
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
    padding: 24,
    paddingBottom: 16,
  },
  backButton: {
    marginRight: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  scrollContent: {
    padding: 24,
    paddingTop: 0,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 16,
  },
  requestCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  requestHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  requestName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    flex: 1,
  },
  statusBadge: {
    backgroundColor: 'rgba(255, 152, 0, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  approvedBadge: {
    backgroundColor: 'rgba(76, 175, 80, 0.2)',
  },
  rejectedBadge: {
    backgroundColor: 'rgba(255, 107, 107, 0.2)',
  },
  statusText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  requestInfo: {
    gap: 8,
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoText: {
    color: '#aaa',
    fontSize: 14,
  },
  votesContainer: {
    backgroundColor: 'rgba(0, 217, 255, 0.05)',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  votesTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  votesRow: {
    flexDirection: 'row',
    gap: 16,
  },
  voteItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  voteText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  approveButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4CAF50',
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  approveButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  rejectButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FF6B6B',
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  rejectButtonText: {
    color: '#fff',
    fontSize: 16,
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
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: '#1a1a2e',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 16,
    color: '#888',
    marginBottom: 16,
  },
  modalInput: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#333',
    borderRadius: 8,
    padding: 12,
    color: '#fff',
    fontSize: 16,
    marginBottom: 16,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  modalCancelButton: {
    flex: 1,
    backgroundColor: '#333',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalCancelText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  modalConfirmButton: {
    flex: 1,
    backgroundColor: '#4CAF50',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalRejectButton: {
    backgroundColor: '#FF6B6B',
  },
  modalButtonDisabled: {
    opacity: 0.6,
  },
  modalConfirmText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});