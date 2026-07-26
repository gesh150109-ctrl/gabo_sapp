import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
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
}

interface Member {
  user_id: string;
  full_name: string;
  absences_count: number;
}

export default function Attendance() {
  const router = useRouter();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [attendees, setAttendees] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(false);

  const fetchData = async () => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      // Fetch sessions
      const sessionsResp = await fetch(`${BACKEND_URL}/api/sessions`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (sessionsResp.ok) {
        const sessionsData = await sessionsResp.json();
        setSessions(sessionsData);
      }

      // Fetch members
      const membersResp = await fetch(`${BACKEND_URL}/api/members`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (membersResp.ok) {
        const membersData = await membersResp.json();
        setMembers(membersData.filter((m: any) => m.is_active && m.role === 'member'));
      }
    } catch (error) {
      console.error('Fetch data error:', error);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  };

  const toggleAttendee = (userId: string) => {
    const newAttendees = new Set(attendees);
    if (newAttendees.has(userId)) {
      newAttendees.delete(userId);
    } else {
      newAttendees.add(userId);
    }
    setAttendees(newAttendees);
  };

  const handleSubmitAttendance = async () => {
    if (!selectedSession) {
      Alert.alert('Error', 'Por favor selecciona una sesión');
      return;
    }

    Alert.alert(
      'Confirmar Asistencia',
      `¿Estás seguro de registrar la asistencia para "${selectedSession.title}"?\n\n` +
        `Presentes: ${attendees.size}\n` +
        `Ausentes: ${members.length - attendees.size}\n\n` +
        `Los miembros con 3 faltas serán expulsados automáticamente.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Registrar',
          onPress: async () => {
            setLoading(true);

            try {
              const token = await storage.secureGet('session_token', null);
              if (!token) return;

              const response = await fetch(`${BACKEND_URL}/api/attendance`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  session_id: selectedSession.session_id,
                  attendees: Array.from(attendees),
                }),
              });

              if (response.ok) {
                const data = await response.json();
                
                let message = 'Asistencia registrada correctamente';
                if (data.expelled_users && data.expelled_users.length > 0) {
                  message += `\n\n⚠️ ${data.expelled_users.length} miembro(s) expulsado(s) por 3 faltas.`;
                }

                Alert.alert('Éxito', message);
                setSelectedSession(null);
                setAttendees(new Set());
                await fetchData();
              } else {
                const error = await response.json();
                Alert.alert('Error', error.detail || 'Error al registrar asistencia');
              }
            } catch (error) {
              console.error('Submit attendance error:', error);
              Alert.alert('Error', 'Error de conexión');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  if (!selectedSession) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#00D9FF" />
          </TouchableOpacity>
          <Text style={styles.title}>Tomar Asistencia</Text>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#00D9FF" />
          }
        >
          <Text style={styles.sectionTitle}>Selecciona una Sesión</Text>

          {sessions.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="calendar-outline" size={64} color="#333" />
              <Text style={styles.emptyText}>No hay sesiones programadas</Text>
            </View>
          ) : (
            sessions.map((session) => (
              <TouchableOpacity
                key={session.session_id}
                style={styles.sessionCard}
                onPress={() => setSelectedSession(session)}
              >
                <View style={styles.sessionInfo}>
                  <Text style={styles.sessionTitle}>{session.title}</Text>
                  <View style={styles.sessionMeta}>
                    <View style={styles.metaRow}>
                      <Ionicons name="calendar" size={16} color="#888" />
                      <Text style={styles.metaText}>{session.date}</Text>
                    </View>
                    <View style={styles.metaRow}>
                      <Ionicons name="time" size={16} color="#888" />
                      <Text style={styles.metaText}>{session.time}</Text>
                    </View>
                    <View style={styles.metaRow}>
                      <Ionicons name="location" size={16} color="#888" />
                      <Text style={styles.metaText}>{session.location}</Text>
                    </View>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={24} color="#00D9FF" />
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => setSelectedSession(null)} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#00D9FF" />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.title} numberOfLines={1}>
            {selectedSession.title}
          </Text>
          <Text style={styles.subtitle}>
            {selectedSession.date} - {selectedSession.time}
          </Text>
        </View>
      </View>

      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <Text style={styles.statNumber}>{attendees.size}</Text>
          <Text style={styles.statLabel}>Presentes</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={[styles.statNumber, styles.absentNumber]}>
            {members.length - attendees.size}
          </Text>
          <Text style={styles.statLabel}>Ausentes</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statNumber}>{members.length}</Text>
          <Text style={styles.statLabel}>Total</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.bulkActionButton}
            onPress={() => setAttendees(new Set(members.map((m) => m.user_id)))}
          >
            <Ionicons name="checkmark-done" size={20} color="#4CAF50" />
            <Text style={styles.bulkActionText}>Marcar Todos</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.bulkActionButton, styles.clearButton]}
            onPress={() => setAttendees(new Set())}
          >
            <Ionicons name="close" size={20} color="#FF6B6B" />
            <Text style={[styles.bulkActionText, styles.clearButtonText]}>Limpiar</Text>
          </TouchableOpacity>
        </View>

        {members.map((member) => {
          const isPresent = attendees.has(member.user_id);
          const isAtRisk = member.absences_count >= 2;

          return (
            <TouchableOpacity
              key={member.user_id}
              style={[styles.memberCard, isAtRisk && styles.memberCardAtRisk]}
              onPress={() => toggleAttendee(member.user_id)}
            >
              <View style={styles.memberInfo}>
                <View
                  style={[
                    styles.checkboxContainer,
                    isPresent && styles.checkboxContainerChecked,
                  ]}
                >
                  {isPresent && <Ionicons name="checkmark" size={20} color="#fff" />}
                </View>
                <View style={styles.memberDetails}>
                  <Text style={styles.memberName}>{member.full_name}</Text>
                  <View style={styles.absencesRow}>
                    <Ionicons
                      name="warning"
                      size={14}
                      color={isAtRisk ? '#FF6B6B' : '#888'}
                    />
                    <Text style={[styles.absencesText, isAtRisk && styles.absencesTextDanger]}>
                      Faltas: {member.absences_count}/3
                    </Text>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity
          style={[styles.submitButton, loading && styles.submitButtonDisabled]}
          onPress={handleSubmitAttendance}
          disabled={loading}
        >
          <Ionicons name="save" size={24} color="#fff" />
          <Text style={styles.submitButtonText}>
            {loading ? 'Registrando...' : 'Registrar Asistencia'}
          </Text>
        </TouchableOpacity>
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
  headerTitleContainer: {
    flex: 1,
  },
  subtitle: {
    fontSize: 14,
    color: '#888',
    marginTop: 4,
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
  sessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a2e',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  sessionInfo: {
    flex: 1,
  },
  sessionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 8,
  },
  sessionMeta: {
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaText: {
    color: '#888',
    fontSize: 14,
  },
  statsBar: {
    flexDirection: 'row',
    backgroundColor: '#1a1a2e',
    marginHorizontal: 24,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#4CAF50',
  },
  absentNumber: {
    color: '#FF6B6B',
  },
  statLabel: {
    fontSize: 12,
    color: '#888',
    marginTop: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  bulkActionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#4CAF50',
  },
  clearButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    borderColor: '#FF6B6B',
  },
  bulkActionText: {
    color: '#4CAF50',
    fontSize: 14,
    fontWeight: '600',
  },
  clearButtonText: {
    color: '#FF6B6B',
  },
  memberCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  memberCardAtRisk: {
    borderWidth: 2,
    borderColor: '#FF6B6B',
  },
  memberInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkboxContainer: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxContainerChecked: {
    backgroundColor: '#4CAF50',
    borderColor: '#4CAF50',
  },
  memberDetails: {
    flex: 1,
  },
  memberName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 4,
  },
  absencesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  absencesText: {
    fontSize: 14,
    color: '#888',
  },
  absencesTextDanger: {
    color: '#FF6B6B',
    fontWeight: '600',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#00D9FF',
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 16,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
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
});
