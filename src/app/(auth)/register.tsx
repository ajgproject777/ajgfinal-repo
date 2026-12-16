import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Href, router } from 'expo-router';
import { RegisterScreen } from '../../screens/RegisterScreen';
import { DemoBanner } from '../../components/DemoBanner';
import { useAuth } from '../../store/auth';
import { DEMO_MODE } from '../../config';
import { colors } from '../../theme/tokens';
import { AuthUser } from '../../services/authService';

export default function RegisterRoute() {
  const { register } = useAuth();

  const handleRegistered = (_user: AuthUser) => {
    router.replace('/home');
  };

  const handleBack = () => {
    router.back();
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {DEMO_MODE && <DemoBanner />}
      <View style={styles.screenWrapper}>
        <RegisterScreen
          onRegister={register}
          onRegistered={handleRegistered}
          onBack={handleBack}
          onRegisterOwner={() => router.push('/register-owner' as Href)}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  screenWrapper: {
    flex: 1,
  },
});
