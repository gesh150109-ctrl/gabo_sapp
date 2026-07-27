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
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/src/contexts/AuthContext';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { storage } from '@/src/utils/storage';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from "expo-file-system/legacy";

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface Material {
  material_id: string;
  session_id: string;
  filename: string;
  file_type: string;
  file_size: number;
  uploaded_by: string;
  uploaded_at: string;
}

interface Session {
  session_id: string;
  title: string;
  date: string;
}

export default function Materials() {
  const router = useRouter();
  const { user } = useAuth();
  const [materials, setMaterials] = useState<Material[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<any>(null);
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const fetchMaterials = async () => {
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

        // Fetch materials for all sessions
        const allMaterials: Material[] = [];
        for (const session of sessionsData) {
          const materialsResp = await fetch(
            `${BACKEND_URL}/api/materials/session/${session.session_id}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (materialsResp.ok) {
            const sessionMaterials = await materialsResp.json();
            allMaterials.push(...sessionMaterials);
          }
        }
        setMaterials(allMaterials);
      }
    } catch (error) {
      console.error('Fetch materials error:', error);
    }
  };

  useEffect(() => {
    fetchMaterials();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchMaterials();
    setRefreshing(false);
  };

  const handlePickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (result.canceled) return;

      const file = result.assets[0];
      
      // Check file size (25 MB limit)
      if (file.size && file.size > 25 * 1024 * 1024) {
        Alert.alert('Error', 'El archivo excede el límite de 25 MB');
        return;
      }

      setSelectedFile(file);
    } catch (error) {
      console.error('Pick file error:', error);
      Alert.alert('Error', 'Error al seleccionar archivo');
    }
  };

  const handleUpload = async () => {
    if (!selectedSession || !selectedFile) {
      Alert.alert('Error', 'Por favor selecciona una sesión y un archivo');
      return;
    }

    setUploading(true);

    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      // Read file as base64
     let base64: string;

if (Platform.OS === 'web') {
  const fileResponse = await fetch(selectedFile.uri);
  const blob = await fileResponse.blob();

  base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onloadend = () => {
      const result = reader.result;

      if (typeof result !== 'string') {
        reject(new Error('No se pudo leer el archivo'));
        return;
      }

      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };

    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
} else {
  base64 = await FileSystem.readAsStringAsync(selectedFile.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
}

      const response = await fetch(`${BACKEND_URL}/api/materials/upload-base64`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          session_id: selectedSession,
          filename: selectedFile.name,
          file_data: base64,
          file_type: selectedFile.mimeType || 'application/octet-stream',
          file_size: selectedFile.size || 0,
        }),
      });

      if (response.ok) {
        Alert.alert('Éxito', 'Material subido correctamente');
        setShowUploadModal(false);
        setSelectedSession('');
        setSelectedFile(null);
        await fetchMaterials();
      } else {
        const error = await response.json();
        Alert.alert('Error', error.detail || 'Error al subir material');
      }
    } catch (error) {
      console.error('Upload error:', error);
      Alert.alert('Error', 'Error al subir archivo');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (materialId: string, filename: string) => {
    setDownloading(materialId);

    try {
      const token = await storage.secureGet('session_token', null);
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/materials/${materialId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const data = await response.json();
        
        // Save file to device
        if (Platform.OS === 'web') {
  const binaryString = atob(data.file_data);
  const bytes = new Uint8Array(binaryString.length);

  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const blob = new Blob([bytes], {
    type: data.file_type || 'application/octet-stream',
  });

  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = downloadUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(downloadUrl);
} else {
  const fileUri = FileSystem.documentDirectory + filename;

  await FileSystem.writeAsStringAsync(fileUri, data.file_data, {
    encoding: FileSystem.EncodingType.Base64,
  });

  Alert.alert('Éxito', `Archivo descargado: ${filename}`);
}
      } else {
        Alert.alert('Error', 'Error al descargar material');
      }
    } catch (error) {
      console.error('Download error:', error);
      Alert.alert('Error', 'Error al descargar archivo');
    } finally {
      setDownloading(null);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  const getFileIcon = (fileType: string) => {
    if (fileType.includes('pdf')) return 'document-text';
    if (fileType.includes('word') || fileType.includes('document')) return 'document';
    if (fileType.includes('sheet') || fileType.includes('excel')) return 'stats-chart';
    if (fileType.includes('presentation') || fileType.includes('powerpoint'))
      return 'easel';
    if (fileType.includes('image')) return 'image';
    if (fileType.includes('video')) return 'videocam';
    return 'document-attach';
  };

  // Group materials by session
  const materialsBySession: { [key: string]: Material[] } = {};
  materials.forEach((material) => {
    if (!materialsBySession[material.session_id]) {
      materialsBySession[material.session_id] = [];
    }
    materialsBySession[material.session_id].push(material);
  });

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
        <Text style={styles.title}>Materiales</Text>
        {isAdmin && (
          <TouchableOpacity
            onPress={() => setShowUploadModal(true)}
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
        {materials.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="folder-open-outline" size={64} color="#333" />
            <Text style={styles.emptyText}>No hay materiales disponibles</Text>
          </View>
        ) : (
          sessions.map((session) => {
            const sessionMaterials = materialsBySession[session.session_id] || [];
            if (sessionMaterials.length === 0) return null;

            return (
              <View key={session.session_id} style={styles.sessionSection}>
                <Text style={styles.sessionTitle}>
                  {session.title} - {session.date}
                </Text>

                {sessionMaterials.map((material) => (
                  <TouchableOpacity
                    key={material.material_id}
                    style={styles.materialCard}
                    onPress={() => handleDownload(material.material_id, material.filename)}
                  >
                    <View style={styles.materialIcon}>
                      <Ionicons
                        name={getFileIcon(material.file_type) as any}
                        size={32}
                        color="#00D9FF"
                      />
                    </View>

                    <View style={styles.materialInfo}>
                      <Text style={styles.materialName} numberOfLines={2}>
                        {material.filename}
                      </Text>
                      <Text style={styles.materialSize}>
                        {formatFileSize(material.file_size)}
                      </Text>
                    </View>

                    {downloading === material.material_id ? (
                      <ActivityIndicator size="small" color="#00D9FF" />
                    ) : (
                      <Ionicons name="download" size={24} color="#00D9FF" />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={showUploadModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowUploadModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Subir Material</Text>
              <TouchableOpacity onPress={() => setShowUploadModal(false)}>
                <Ionicons name="close" size={28} color="#666" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalForm}>
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Sesión *</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.sessionPills}>
                    {sessions.map((session) => (
                      <TouchableOpacity
                        key={session.session_id}
                        style={[
                          styles.sessionPill,
                          selectedSession === session.session_id && styles.sessionPillActive,
                        ]}
                        onPress={() => setSelectedSession(session.session_id)}
                      >
                        <Text
                          style={[
                            styles.sessionPillText,
                            selectedSession === session.session_id &&
                              styles.sessionPillTextActive,
                          ]}
                        >
                          {session.title}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Archivo *</Text>
                <TouchableOpacity style={styles.filePickerButton} onPress={handlePickFile}>
                  <Ionicons name="document-attach" size={24} color="#00D9FF" />
                  <Text style={styles.filePickerText}>
                    {selectedFile ? selectedFile.name : 'Seleccionar Archivo'}
                  </Text>
                </TouchableOpacity>
                {selectedFile && (
                  <Text style={styles.fileSizeText}>
                    Tamaño: {formatFileSize(selectedFile.size || 0)}
                  </Text>
                )}
              </View>

              <View style={styles.infoBox}>
                <Ionicons name="information-circle" size={20} color="#00D9FF" />
                <Text style={styles.infoBoxText}>
                  Tamaño máximo: 25 MB. Formatos soportados: PDF, Word, Excel, PowerPoint,
                  imágenes, etc.
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.submitButton, uploading && styles.submitButtonDisabled]}
                onPress={handleUpload}
                disabled={uploading}
              >
                <Text style={styles.submitButtonText}>
                  {uploading ? 'Subiendo...' : 'Subir Material'}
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
  sessionSection: {
    marginBottom: 24,
  },
  sessionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#00D9FF',
    marginBottom: 12,
  },
  materialCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    gap: 12,
  },
  materialIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  materialInfo: {
    flex: 1,
  },
  materialName: {
    fontSize: 16,
    fontWeight: '500',
    color: '#fff',
    marginBottom: 4,
  },
  materialSize: {
    fontSize: 14,
    color: '#888',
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
  sessionPills: {
    flexDirection: 'row',
    gap: 8,
  },
  sessionPill: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#333',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  sessionPillActive: {
    backgroundColor: '#00D9FF',
    borderColor: '#00D9FF',
  },
  sessionPillText: {
    color: '#888',
    fontSize: 14,
    fontWeight: '600',
  },
  sessionPillTextActive: {
    color: '#fff',
  },
  filePickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#00D9FF',
    borderRadius: 8,
    padding: 16,
  },
  filePickerText: {
    flex: 1,
    color: '#00D9FF',
    fontSize: 16,
  },
  fileSizeText: {
    color: '#888',
    fontSize: 14,
    marginTop: 8,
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
});