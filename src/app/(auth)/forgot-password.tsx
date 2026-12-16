import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ForgotPasswordScreen } from '../../screens/ForgotPasswordScreen';
import { DemoBanner } from '../../components/DemoBanner';
import { DEMO_MODE } from '../../config';
import { colors } from '../../theme/tokens';

export default function ForgotPasswordRoute() {
  const handleBack = () => {
    router.back();
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {DEMO_MODE && <DemoBanner />}
      <View style={styles.screenWrapper}>
        <ForgotPasswordScreen onBack={handleBack} />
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
