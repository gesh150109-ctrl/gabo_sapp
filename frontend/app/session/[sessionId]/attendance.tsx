import { useEffect, useState } from 'react';
import {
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

interface AttendanceRecord {
  attendance_id: string;
  user_id: string;
  user_name?: string;
  present: boolean;
}

export default function SessionAttendanceScreen() {
  const router = useRouter();
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAttendance = async () => {
      try {
        const token = await storage.secureGet('session_token', null);

        if (!token || !sessionId) {
          return;
        }

        const response = await fetch(
          `${BACKEND_URL}/api/attendance/session/${sessionId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.ok) {
          const data = await response.json();
          setRecords(data);
        }
      } catch (error) {
        console.error('Fetch session attendance error:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchAttendance();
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

  const presentCount = records.filter((record) => record.present).length;
  const absentCount = records.length - presentCount;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace(`/session/${sessionId}` as any);
            }
          }}
        >
          <Ionicons name="arrow-back" size={24} color="#00D9FF" />
        </TouchableOpacity>

        <Text style={styles.title}>Asistencia</Text>
      </View>

      <View style={styles.stats}>
        <View style={styles.statItem}>
          <Text style={styles.statNumber}>{presentCount}</Text>
          <Text style={styles.statLabel}>Presentes</Text>
        </View>

        <View style={styles.statItem}>
          <Text style={styles.statNumber}>{absentCount}</Text>
          <Text style={styles.statLabel}>Ausentes</Text>
        </View>

        <View style={styles.statItem}>
          <Text style={styles.statNumber}>{records.length}</Text>
          <Text style={styles.statLabel}>Total</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {records.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="people-outline" size={64} color="#333" />
            <Text style={styles.emptyText}>
              No hay asistencia registrada para esta sesión
            </Text>
          </View>
        ) : (
          records.map((record) => (
            <View key={record.attendance_id} style={styles.recordCard}>
              <View>
                <Text style={styles.memberName}>
                  {record.user_name || 'Usuario'}
                </Text>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  record.present
                    ? styles.presentBadge
                    : styles.absentBadge,
                ]}
              >
                <Ionicons
                  name={record.present ? 'checkmark' : 'close'}
                  size={18}
                  color="#fff"
                />

                <Text style={styles.statusText}>
                  {record.present ? 'Presente' : 'Ausente'}
                </Text>
              </View>
            </View>
          ))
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
  stats: {
    flexDirection: 'row',
    marginHorizontal: 24,
    marginBottom: 20,
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    paddingVertical: 16,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#00D9FF',
  },
  statLabel: {
    fontSize: 13,
    color: '#aaa',
    marginTop: 4,
  },
  content: {
    padding: 24,
    paddingTop: 0,
  },
  recordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1a1a2e',
    padding: 16,
    borderRadius: 12,
    marginBottom: 10,
  },
  memberName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  presentBadge: {
    backgroundColor: '#2E7D32',
  },
  absentBadge: {
    backgroundColor: '#C62828',
  },
  statusText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  emptyState: {
    alignItems: 'center',
    marginTop: 80,
  },
  emptyText: {
    color: '#888',
    textAlign: 'center',
    fontSize: 16,
    marginTop: 16,
  },
});