import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

type CreatedRequest = {
  request_id: string;
};

export default function Apply() {
  const router = useRouter();

  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    university_code: '',
    phone_number: '',
  });

  const [loading, setLoading] = useState(false);

  const registerRequestPushToken = async (
  requestId: string
): Promise<boolean> => {
  if (Platform.OS === 'web') {
    return false;
  }

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(
        'default',
        {
          name: 'Notificaciones',
          importance:
            Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
        }
      );
    }

    const currentPermissions =
      await Notifications.getPermissionsAsync();

    let finalStatus = currentPermissions.status;

    if (finalStatus !== 'granted') {
      const requestedPermissions =
        await Notifications.requestPermissionsAsync();

      finalStatus = requestedPermissions.status;
    }

    if (finalStatus !== 'granted') {
      console.log(
        'El usuario no concedió permiso para notificaciones'
      );
      return false;
    }

    const tokenResult =
      await Notifications.getDevicePushTokenAsync();

    const deviceToken = tokenResult.data;

    if (!deviceToken) {
      console.warn(
        'Firebase no devolvió un token del dispositivo'
      );
      return false;
    }

    console.log(
      'Enviando POST /register-push',
      {
        request_id: requestId,
        platform: Platform.OS,
        token_inicio: deviceToken.substring(0, 25),
      }
    );

    const registerResponse = await fetch(
      `${BACKEND_URL}/api/register-push`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          request_id: requestId,
          user_id: null,
          platform: Platform.OS,
          device_token: deviceToken,
        }),
      }
    );

    console.log(
      'register-push status:',
      registerResponse.status
    );

    const responseText =
      await registerResponse.text();

    console.log(
      'register-push response:',
      responseText
    );

    if (!registerResponse.ok) {
      console.warn(
        'No se pudo registrar el token de la solicitud:',
        registerResponse.status,
        responseText
      );

      return false;
    }

    console.log(
      'Token registrado para la solicitud:',
      requestId
    );

    return true;
  } catch (error) {
    console.error(
      'Error registrando notificaciones para la solicitud:',
      error
    );

    return false;
  }
};

  const handleSubmit = async () => {
  const cleanedFormData = {
    full_name: formData.full_name.trim(),
    email: formData.email.trim().toLowerCase(),
    university_code: formData.university_code.trim(),
    phone_number: formData.phone_number.trim(),
  };

  if (
    !cleanedFormData.full_name ||
    !cleanedFormData.email ||
    !cleanedFormData.university_code ||
    !cleanedFormData.phone_number
  ) {
    const message = 'Por favor completa todos los campos';

    if (Platform.OS === 'web') {
      window.alert(message);
    } else {
      Alert.alert('Error', message);
    }

    return;
  }

  setLoading(true);

  try {
    const response = await fetch(
      `${BACKEND_URL}/api/requests`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(cleanedFormData),
      }
    );

    const responseData = await response.json();

    if (!response.ok) {
      const message =
        responseData.detail ||
        'Error al enviar la solicitud';

      if (Platform.OS === 'web') {
        window.alert(message);
      } else {
        Alert.alert('Error', message);
      }

      return;
    }

    const createdRequest =
      responseData as CreatedRequest;

    if (!createdRequest.request_id) {
      throw new Error(
        'El backend no devolvió el request_id'
      );
    }

    console.log(
      'Antes de registrar push. request_id =',
      createdRequest.request_id
    );

    const notificationsRegistered =
      await registerRequestPushToken(
        createdRequest.request_id
      );

    console.log(
      'Resultado registerRequestPushToken =',
      notificationsRegistered
    );

    let message =
      'Tu solicitud ha sido enviada correctamente. ' +
      'Los miembros votarán y los administradores ' +
      'revisarán tu solicitud.';

    if (
      Platform.OS !== 'web' &&
      notificationsRegistered
    ) {
      message +=
        ' Recibirás una notificación cuando sea procesada.';
    } else if (Platform.OS !== 'web') {
      message +=
        ' No se pudieron activar las notificaciones, ' +
        'pero tu solicitud fue registrada correctamente.';
    }

    if (Platform.OS === 'web') {
      window.alert(message);
      router.back();
    } else {
      Alert.alert(
        '¡Solicitud enviada!',
        message,
        [
          {
            text: 'Entendido',
            onPress: () => router.back(),
          },
        ]
      );
    }
  } catch (error) {
    console.error('Apply error:', error);

    const message =
      'Error de conexión. Intenta nuevamente.';

    if (Platform.OS === 'web') {
      window.alert(message);
    } else {
      Alert.alert('Error', message);
    }
  } finally {
    setLoading(false);
  }
};
  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : 'height'
        }
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <TouchableOpacity
              onPress={handleGoBack}
              style={styles.backButton}
            >
              <Ionicons
                name="arrow-back"
                size={24}
                color="#00D9FF"
              />
            </TouchableOpacity>

            <Text style={styles.title}>
              Solicitar Ingreso
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.inputContainer}>
              <Text style={styles.label}>
                Nombre Completo
              </Text>

              <TextInput
                style={styles.input}
                placeholder="Ingresa tu nombre completo"
                placeholderTextColor="#666"
                value={formData.full_name}
                onChangeText={(text) =>
                  setFormData({
                    ...formData,
                    full_name: text,
                  })
                }
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>
                Correo Electrónico
              </Text>

              <TextInput
                style={styles.input}
                placeholder="tu@correo.com"
                placeholderTextColor="#666"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={formData.email}
                onChangeText={(text) =>
                  setFormData({
                    ...formData,
                    email: text,
                  })
                }
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>
                Código Universitario
              </Text>

              <TextInput
                style={styles.input}
                placeholder="Ej: 20201234"
                placeholderTextColor="#666"
                autoCapitalize="characters"
                value={formData.university_code}
                onChangeText={(text) =>
                  setFormData({
                    ...formData,
                    university_code: text,
                  })
                }
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>
                Número de Teléfono
              </Text>

              <TextInput
                style={styles.input}
                placeholder="+51 999 999 999"
                placeholderTextColor="#666"
                keyboardType="phone-pad"
                value={formData.phone_number}
                onChangeText={(text) =>
                  setFormData({
                    ...formData,
                    phone_number: text,
                  })
                }
              />
            </View>

            <TouchableOpacity
              style={[
                styles.submitButton,
                loading &&
                  styles.submitButtonDisabled,
              ]}
              onPress={handleSubmit}
              disabled={loading}
            >
              <Text style={styles.submitButtonText}>
                {loading
                  ? 'Enviando...'
                  : 'Enviar Solicitud'}
              </Text>
            </TouchableOpacity>

            <View style={styles.infoBox}>
              <Ionicons
                name="information-circle"
                size={24}
                color="#00D9FF"
              />

              <Text style={styles.infoText}>
                Una vez enviada tu solicitud, los
                miembros actuales votarán y los
                administradores revisarán tu perfil.
                Recibirás una notificación cuando tu
                solicitud sea procesada.
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 32,
  },
  backButton: {
    marginRight: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  form: {
    gap: 20,
  },
  inputContainer: {
    gap: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  input: {
    backgroundColor: '#1a1a2e',
    borderWidth: 1,
    borderColor: '#333',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: '#fff',
    fontSize: 16,
  },
  submitButton: {
    backgroundColor: '#00D9FF',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  infoBox: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    padding: 16,
    borderRadius: 12,
    gap: 12,
    marginTop: 8,
  },
  infoText: {
    flex: 1,
    color: '#aaa',
    fontSize: 14,
    lineHeight: 20,
  },
});