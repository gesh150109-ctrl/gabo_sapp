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
import { useAuth } from '@/src/contexts/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { storage } from '@/src/utils/storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface Member {
  user_id: string;
  full_name: string;
  email: string;
  university_code: string;
  phone_number: string;
  role: string;
  is_active: boolean;
  absences_count: number;
}

export default function Members() {
  const router = useRouter();
  const { user } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const isSuperAdmin = user?.role === 'super_admin';

  const fetchMembers = async () => {
    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/members`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const data = await response.json();
        setMembers(data);
      }
    } catch (error) {
      console.error('Fetch members error:', error);
    }
  };

  useEffect(() => {
    fetchMembers();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchMembers();
    setRefreshing(false);
  };

  const handlePromoteToAdmin = async (
  memberId: string,
  memberName: string
) => {
  console.log("=== PROMOTE ===");
  console.log("1. Entró");
  console.log("window:", typeof window);
  console.log("window.confirm:", typeof (window as any)?.confirm);

  const confirmed =
    typeof window === "undefined" ||
    window.confirm(
      `¿Estás seguro que deseas promover a ${memberName} como administrador?`
    );

  console.log("2. Confirmado:", confirmed);

  if (!confirmed) return;

  try {
    const token = await storage.secureGet("session_token", null);
    console.log("3. Token:", token ? "OK" : "NULL");

    if (!token) {
      Alert.alert("Debug", "No hay token");
      return;
    }

    console.log("4. Antes del fetch");

    const response = await fetch(
      `${BACKEND_URL}/api/members/${memberId}/promote`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    console.log("5. Status:", response.status);

    if (response.ok) {
      console.log("6. Éxito");

      const message = "Miembro promovido a administrador";

      if (typeof window !== "undefined") {
        window.alert(message);
      } else {
        Alert.alert("Éxito", message);
      }

      await fetchMembers();
    } else {
      const error = await response.json();
      console.log("7. Error:", error);

      const message =
        error.detail || "Error al promover miembro";

      if (typeof window !== "undefined") {
        window.alert(message);
      } else {
        Alert.alert("Error", message);
      }
    }
  } catch (error) {
    console.log("8. EXCEPCIÓN:", error);

    if (typeof window !== "undefined") {
      window.alert("Error de conexión");
    } else {
      Alert.alert("Error", String(error));
    }
  }
};

  const handleDemoteAdmin = async (
  memberId: string,
  memberName: string
) => {
  console.log("=== DEMOTE ===");
  console.log("1. Entró");
  console.log("window:", typeof window);
  console.log("window.confirm:", typeof (window as any)?.confirm);

  // PRUEBA TEMPORAL
const confirmed = true;

  try {
    const token = await storage.secureGet("session_token", null);
    console.log("3. Token:", token ? "OK" : "NULL");

    if (!token) {
      Alert.alert("Debug", "No hay token");
      return;
    }

    console.log("4. Antes del fetch");

    const response = await fetch(
      `${BACKEND_URL}/api/members/${memberId}/demote`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    console.log("5. Status:", response.status);

    if (response.ok) {
      console.log("6. Éxito");

      const message = "Privilegios de administrador removidos";

      if (typeof window !== "undefined") {
        window.alert(message);
      } else {
        Alert.alert("Éxito", message);
      }

      await fetchMembers();
    } else {
      const error = await response.json();
      console.log("7. Error:", error);

      const message =
        error.detail || "Error al remover privilegios";

      if (typeof window !== "undefined") {
        window.alert(message);
      } else {
        Alert.alert("Error", message);
      }
    }
  } catch (error) {
    console.log("8. EXCEPCIÓN:", error);

    if (typeof window !== "undefined") {
      window.alert("Error de conexión");
    } else {
      Alert.alert("Error", String(error));
    }
  }
};

  const handleExpelMember = async (
  memberId: string,
  memberName: string
) => {
  const confirmed =
    typeof window === 'undefined' ||
    window.confirm(
      `¿Estás seguro que deseas expulsar a ${memberName} del círculo?`
    );

  if (!confirmed) return;

  try {
    const token = await storage.secureGet('session_token', null);
    if (!token) return;

    const response = await fetch(
      `${BACKEND_URL}/api/members/${memberId}/expel`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (response.ok) {
      const message = 'Miembro expulsado del círculo';

      if (typeof window !== 'undefined') {
        window.alert(message);
      } else {
        Alert.alert('Éxito', message);
      }

      await fetchMembers();
    } else {
      const error = await response.json();
      const message =
        error.detail || 'Error al expulsar miembro';

      if (typeof window !== 'undefined') {
        window.alert(message);
      } else {
        Alert.alert('Error', message);
      }
    }
  } catch (error) {
    console.error('Expel error:', error);

    if (typeof window !== 'undefined') {
      window.alert('Error de conexión');
    } else {
      Alert.alert('Error', 'Error de conexión');
    }
  }
};

  const activeMembers = members.filter((m) => m.is_active);
  const inactiveMembers = members.filter((m) => !m.is_active);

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
        <Text style={styles.title}>Miembros</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#00D9FF" />
        }
      >
        {activeMembers.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Activos ({activeMembers.length})</Text>
            {activeMembers.map((member) => (
              <View key={member.user_id} style={styles.memberCard}>
                <View style={styles.memberHeader}>
                  <View style={styles.memberInfo}>
                    <View style={styles.avatarCircle}>
                      <Ionicons name="person" size={24} color="#00D9FF" />
                    </View>
                    <View style={styles.memberDetails}>
                      <Text style={styles.memberName}>{member.full_name}</Text>
                      <View style={styles.roleBadge}>
                        <Ionicons
                          name={
                            member.role === 'super_admin'
                              ? 'shield-checkmark'
                              : member.role === 'admin'
                              ? 'shield'
                              : 'person'
                          }
                          size={14}
                          color="#fff"
                        />
                        <Text style={styles.roleText}>
                          {member.role === 'super_admin'
                            ? 'Super Admin'
                            : member.role === 'admin'
                            ? 'Admin'
                            : 'Miembro'}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                <View style={styles.memberInfoSection}>
                  <View style={styles.infoRow}>
                    <Ionicons name="mail" size={16} color="#888" />
                    <Text style={styles.infoText}>{member.email}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Ionicons name="school" size={16} color="#888" />
                    <Text style={styles.infoText}>{member.university_code}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Ionicons name="call" size={16} color="#888" />
                    <Text style={styles.infoText}>{member.phone_number}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Ionicons
                      name="warning"
                      size={16}
                      color={member.absences_count >= 2 ? '#FF6B6B' : '#888'}
                    />
                    <Text
                      style={[
                        styles.infoText,
                        member.absences_count >= 2 && styles.warningText,
                      ]}
                    >
                      Faltas: {member.absences_count}/3
                    </Text>
                  </View>
                </View>

                {isAdmin && member.user_id !== user?.user_id && (
                  <View style={styles.actionsContainer}>
                    {member.role === 'member' && (
                      <TouchableOpacity
                        style={styles.actionButton}
                        onPress={() => handlePromoteToAdmin(member.user_id, member.full_name)}
                      >
                        <Ionicons name="arrow-up" size={18} color="#00D9FF" />
                        <Text style={styles.actionButtonText}>Promover a Admin</Text>
                      </TouchableOpacity>
                    )}

                    {member.role === 'admin' && isSuperAdmin && (
                      <TouchableOpacity
                        style={[styles.actionButton, styles.warningButton]}
                        onPress={() => handleDemoteAdmin(member.user_id, member.full_name)}
                      >
                        <Ionicons name="arrow-down" size={18} color="#FF9800" />
                        <Text style={[styles.actionButtonText, styles.warningButtonText]}>
                          Remover Admin
                        </Text>
                      </TouchableOpacity>
                    )}

                    {member.role !== 'super_admin' && (
                      <TouchableOpacity
                        style={[styles.actionButton, styles.dangerButton]}
                        onPress={() => handleExpelMember(member.user_id, member.full_name)}
                      >
                        <Ionicons name="close-circle" size={18} color="#FF6B6B" />
                        <Text style={[styles.actionButtonText, styles.dangerButtonText]}>
                          Expulsar
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            ))}
          </>
        )}

        {inactiveMembers.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { marginTop: 24 }]}>
              Inactivos ({inactiveMembers.length})
            </Text>
            {inactiveMembers.map((member) => (
              <View key={member.user_id} style={[styles.memberCard, styles.inactiveMemberCard]}>
                <View style={styles.memberHeader}>
                  <View style={styles.memberInfo}>
                    <View style={[styles.avatarCircle, styles.inactiveAvatar]}>
                      <Ionicons name="person" size={24} color="#666" />
                    </View>
                    <View style={styles.memberDetails}>
                      <Text style={[styles.memberName, styles.inactiveMemberName]}>
                        {member.full_name}
                      </Text>
                      <Text style={styles.inactiveLabel}>INACTIVO</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.memberInfoSection}>
                  <View style={styles.infoRow}>
                    <Ionicons name="mail" size={16} color="#666" />
                    <Text style={[styles.infoText, styles.inactiveText]}>{member.email}</Text>
                  </View>
                </View>
              </View>
            ))}
          </>
        )}

        {members.length === 0 && (
          <View style={styles.emptyState}>
            <Ionicons name="people-outline" size={64} color="#333" />
            <Text style={styles.emptyText}>No hay miembros</Text>
          </View>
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
  memberCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  inactiveMemberCard: {
    opacity: 0.6,
  },
  memberHeader: {
    marginBottom: 12,
  },
  memberInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  inactiveAvatar: {
    backgroundColor: 'rgba(102, 102, 102, 0.1)',
  },
  memberDetails: {
    flex: 1,
    gap: 4,
  },
  memberName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  inactiveMemberName: {
    color: '#666',
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  roleText: {
    color: '#888',
    fontSize: 12,
    fontWeight: '600',
  },
  inactiveLabel: {
    color: '#666',
    fontSize: 12,
    fontWeight: '600',
  },
  memberInfoSection: {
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
  inactiveText: {
    color: '#666',
  },
  warningText: {
    color: '#FF6B6B',
    fontWeight: '600',
  },
  actionsContainer: {
    gap: 8,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#00D9FF',
  },
  warningButton: {
    backgroundColor: 'rgba(255, 152, 0, 0.1)',
    borderColor: '#FF9800',
  },
  dangerButton: {
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    borderColor: '#FF6B6B',
  },
  actionButtonText: {
    color: '#00D9FF',
    fontSize: 14,
    fontWeight: '600',
  },
  warningButtonText: {
    color: '#FF9800',
  },
  dangerButtonText: {
    color: '#FF6B6B',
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