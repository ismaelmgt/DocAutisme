import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  AppState,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  QueryClient,
  QueryClientProvider,
  focusManager,
} from '@tanstack/react-query';
import type { SpecialistSummary } from '@paps/shared';

import { colors, typography } from './src/theme/tokens';
import {
  clearSession,
  hasSeenOnboarding,
  loadStoredSession,
  markOnboardingSeen,
} from './src/api/client';
import {
  useAccessToken,
  useMe,
  usePracticeAgenda,
  useUnreadCount,
  useUnreadNotifications,
  useNotifications,
  useAgenda,
} from './src/api/hooks';
import { useDeviceNotifications } from './src/api/useDeviceNotifications';
import { Icon, type IconName } from './src/components/Icon';
import { Button } from './src/components/ui';
import { ActivityBar } from './src/components/ActivityBar';
import { DirectoryScreen } from './src/screens/DirectoryScreen';
import { FavoritesScreen } from './src/screens/FavoritesScreen';
import { AgendaScreen } from './src/screens/AgendaScreen';
import { ParentProfileScreen } from './src/screens/ParentProfileScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { PracticeAgendaScreen } from './src/screens/PracticeAgendaScreen';
import { PracticeAvailabilityScreen } from './src/screens/PracticeAvailabilityScreen';
import { PracticePatientScreen } from './src/screens/PracticePatientScreen';
import { PracticePatientsScreen } from './src/screens/PracticePatientsScreen';
import { PracticeProfileScreen } from './src/screens/PracticeProfileScreen';
import { ConversationsScreen } from './src/screens/ConversationsScreen';
import { ThreadScreen } from './src/screens/ThreadScreen';
import { BookingScreen } from './src/screens/BookingScreen';
import { RegisterScreen } from './src/screens/RegisterScreen';
import { SignInScreen } from './src/screens/SignInScreen';
import { ChildProfileScreen } from './src/screens/ChildProfileScreen';
import { ChildrenScreen } from './src/screens/ChildrenScreen';
import { DeleteAccountScreen } from './src/screens/DeleteAccountScreen';
import { SpecialistDetailScreen } from './src/screens/SpecialistDetailScreen';

/**
 * Les données ne sont jamais considérées comme fraîches.
 *
 * Un agenda, une file de demandes ou une grille de créneaux changent depuis
 * l'autre bout — l'autre partie confirme, annule, réserve. Garder un cache
 * « frais » trente secondes donnait une interface qui montrait l'état d'avant.
 * On recharge donc à chaque affichage d'écran, à chaque retour dans
 * l'application et à chaque retour du réseau ; le cache ne sert plus qu'à
 * éviter l'écran blanc pendant le rechargement.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 0,
      refetchOnMount: 'always',
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
  },
});

/**
 * React Query ne connaît pas le cycle de vie d'une application mobile : sans
 * ce branchement, revenir depuis l'arrière-plan n'aurait rien rechargé.
 */
focusManager.setEventListener(handleFocus => {
  const subscription = AppState.addEventListener('change', state =>
    handleFocus(state === 'active'),
  );
  return () => subscription.remove();
});

export type RootStackParamList = {
  Tabs: undefined;
  SignIn: undefined;
  Specialist: { id: string; name: string };
  Register: { role?: 'PARENT' | 'PRO' } | undefined;
  Onboarding: undefined;
  ChildProfile: undefined;
  Account: undefined;
  Calendar: undefined;
  Notifications: undefined;
  ParentProfile: undefined;
  Children: undefined;
  DeleteAccount: undefined;
  Patient: { parentId: string; name: string };
  Availability: undefined;
  Thread: { id: string; name: string };
  Booking: {
    specialistId: string;
    name: string;
    /** Renseigné quand on déplace un rendez-vous existant. */
    rescheduleOf?: { id: string; startsAt: string };
  };
};

/**
 * En-tête de page intérieure : une flèche de retour, pas de barre titrée.
 * Le nom de l'écran est déjà porté par la page elle-même ; le répéter dans une
 * bande colorée alourdissait sans rien apprendre.
 */
const backOnly = {
  title: '',
  // Sans cela, iOS écrit le nom de l'écran précédent à côté de la flèche —
  // « Tabs », qui ne veut rien dire pour qui utilise l'application.
  headerBackButtonDisplayMode: 'minimal' as const,
  headerBackTitle: '',
  headerShadowVisible: false,
  headerStyle: { backgroundColor: colors.background },
  headerTintColor: colors.text,
};

/** Variante pour les écrans dont le haut de page est déjà foncé. */
const backOnlyOnDark = {
  ...backOnly,
  headerStyle: { backgroundColor: colors.primaryDark },
  headerTintColor: '#ffffff',
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tabs = createBottomTabNavigator();

/**
 * Racine de l'app.
 *
 * Le paywall est monté ici, au-dessus de la navigation : n'importe quel écran
 * peut le déclencher (une carte de l'annuaire, une fiche, un favori) sans avoir
 * à le connaître.
 */
export default function App() {
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [onboarded, setOnboarded] = useState(true);

  // Le jeton stocké et l'indicateur de première ouverture sont relus avant le
  // premier rendu : sans cela l'app s'afficherait déconnectée une fraction de
  // seconde à chaque lancement, et l'écran de découverte clignoterait.
  useEffect(() => {
    void Promise.all([loadStoredSession(), hasSeenOnboarding()])
      .then(([, seen]) => setOnboarded(seen))
      .finally(() => setSessionLoaded(true));
  }, []);

  if (!sessionLoaded) {
    return (
      <View style={styles.boot}>
        <Image
          source={require('./assets/brand/logo-lockup.png')}
          style={styles.bootLogo}
          resizeMode="contain"
        />
      </View>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" />
        <View style={styles.root}>
          <AppNavigator
            onboarded={onboarded}
            onOnboardingDone={() => setOnboarded(true)}
          />
          <View style={styles.activity} pointerEvents="none">
            <ActivityBar />
          </View>
        </View>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}

function AppNavigator({
  onboarded,
  onOnboardingDone,
}: {
  /** false tant que l'écran de découverte n'a pas été vu. */
  onboarded: boolean;
  onOnboardingDone: () => void;
}) {
  // Android est en affichage bord à bord : sans cette marge la barre d'onglets
  // passe sous la barre de navigation système.
  const insets = useSafeAreaInsets();
  const hasToken = useAccessToken() !== null;
  const {
    data: user,
    isError: identityFailed,
    refetch: refetchMe,
  } = useMe(hasToken);
  const isAuthenticated = Boolean(user);
  const { data: unread } = useUnreadCount(isAuthenticated);
  const { data: notifCount } = useUnreadNotifications(isAuthenticated);
  const { data: notifications } = useNotifications(isAuthenticated);

  // Les rappels programmés ne concernent que le parent : c'est lui qu'un
  // rendez-vous manqué pénalise, et lui seul a un agenda personnel.
  const { data: agenda } = useAgenda(user?.role === 'PARENT');

  // Bandeau, pastille et rappels programmés sur l'appareil.
  useDeviceNotifications(notifications, notifCount?.count ?? 0, agenda?.upcoming);

  /**
   * Un praticien ne cherche pas un praticien : son application n'a ni annuaire
   * ni favoris, mais un agenda et ses patients. Les onglets se décident donc
   * sur le rôle, pas sur un réglage.
   */
  const isPractitioner = user?.role === 'PRO';

  // Demandes à confirmer : la pastille de l'onglet Agenda. La fenêtre importe
  // peu, la file d'attente n'est pas bornée par elle.
  const todayKey = new Date().toISOString().slice(0, 10);
  const { data: practiceAgenda } = usePracticeAgenda(
    todayKey,
    todayKey,
    isPractitioner,
  );
  const pendingCount = practiceAgenda?.pending.length ?? 0;

  /**
   * Rien n'est accessible sans compte.
   *
   * La porte se décide sur le **jeton**, pas sur les données mises en cache :
   * une requête désactivée garde son dernier résultat, si bien qu'après une
   * déconnexion l'application continuait d'afficher l'utilisateur précédent.
   * Plus de jeton, plus d'application — sans condition.
   */
  if (!hasToken) {
    /** Quitter la découverte la clôt pour de bon, quel que soit le chemin pris. */
    const leaveOnboarding = () => {
      onOnboardingDone();
      void markOnboardingSeen();
    };

    return (
      <NavigationContainer>
        <Stack.Navigator
          screenOptions={{ headerShown: false }}
          initialRouteName={onboarded ? 'SignIn' : 'Onboarding'}
        >
          <Stack.Screen name="Onboarding">
            {({ navigation }) => (
              <OnboardingScreen
                onRegister={role => {
                  leaveOnboarding();
                  navigation.navigate('Register', { role });
                }}
                onSignIn={() => {
                  leaveOnboarding();
                  navigation.navigate('SignIn');
                }}
              />
            )}
          </Stack.Screen>

          <Stack.Screen name="SignIn">
            {({ navigation }) => (
              <SignInScreen
                onGoToRegister={() => navigation.navigate('Register')}
              />
            )}
          </Stack.Screen>

          <Stack.Screen
            name="Register"
            options={{ presentation: 'fullScreenModal' }}
          >
            {({ navigation, route }) => (
              <RegisterScreen
                initialRole={route.params?.role}
                onRegistered={() => navigation.popTo('SignIn')}
                onGoToLogin={() => navigation.popTo('SignIn')}
              />
            )}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    );
  }

  // Le jeton est là, l'identité arrive : montrer la connexion ici la ferait
  // clignoter à chaque lancement. Mais si elle ne revient pas — serveur
  // injoignable, jeton périmé — il faut pouvoir sortir de cet écran plutôt
  // que de devoir tuer l'application.
  if (!user) {
    return (
      <View style={styles.boot}>
        {identityFailed ? (
          <View style={styles.bootBox}>
            <Text style={styles.bootTitle}>
              Connexion au serveur impossible
            </Text>
            <Text style={styles.bootText}>
              Vérifiez votre connexion, puis réessayez. Vous pouvez aussi
              repartir de l'écran de connexion.
            </Text>
            <Button
              label="Réessayer"
              fullWidth
              onPress={() => void refetchMe()}
            />
            <Button
              label="Revenir à la connexion"
              variant="outline"
              fullWidth
              onPress={() => void clearSession()}
            />
          </View>
        ) : (
          <View style={styles.bootBrand}>
            <Image
              source={require('./assets/brand/logo-lockup.png')}
              style={styles.bootLogo}
              resizeMode="contain"
            />
            <ActivityIndicator color={colors.primary} />
          </View>
        )}
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="Tabs" options={{ headerShown: false, title: '' }}>
          {() => (
            <Tabs.Navigator
              screenOptions={({ route }) => ({
                headerShown: false,
                tabBarActiveTintColor: colors.primary,
                tabBarInactiveTintColor: colors.textFaint,
                tabBarStyle: [
                  styles.tabBar,
                  { height: 60 + insets.bottom, paddingBottom: insets.bottom },
                ],
                tabBarLabelStyle: styles.tabLabel,
                // La pastille ne s'affiche que sur l'onglet Échanges, et
                // seulement s'il y a quelque chose à lire.
                tabBarBadge:
                  route.name === 'Échanges' && (unread?.unread ?? 0) > 0
                    ? unread?.unread
                    : route.name === 'Agenda' && pendingCount > 0
                    ? pendingCount
                    : undefined,
                tabBarBadgeStyle: styles.tabBadge,
                tabBarIcon: ({ color, focused }) => {
                  const icons: Record<string, IconName> = {
                    Annuaire: 'search',
                    Échanges: 'message',
                    'Rendez-vous': 'calendar',
                    Favoris: 'heart',
                    Agenda: 'calendar',
                    Patients: 'user',
                    'Ma fiche': 'pencil',
                  };
                  const name = icons[route.name] ?? 'search';
                  return (
                    <Icon
                      name={name}
                      size={20}
                      color={color}
                      filled={focused && name === 'heart'}
                    />
                  );
                },
              })}
            >
              {isPractitioner ? (
                <>
                  <Tabs.Screen name="Agenda">
                    {({ navigation }) => (
                      <PracticeAgendaScreen
                        accountName={user.displayName}
                        onOpenAccount={() =>
                          navigation.getParent()?.navigate('Account')
                        }
                        onOpenNotifications={() =>
                          navigation.getParent()?.navigate('Notifications')
                        }
                        unreadNotifications={notifCount?.count ?? 0}
                        onOpenPatient={(parentId: string, name: string) =>
                          navigation
                            .getParent()
                            ?.navigate('Patient', { parentId, name })
                        }
                      />
                    )}
                  </Tabs.Screen>

                  <Tabs.Screen name="Patients">
                    {({ navigation }) => (
                      <PracticePatientsScreen
                        onOpenPatient={(parentId: string, name: string) =>
                          navigation
                            .getParent()
                            ?.navigate('Patient', { parentId, name })
                        }
                      />
                    )}
                  </Tabs.Screen>

                  <Tabs.Screen name="Échanges">
                    {({ navigation }) => (
                      <ConversationsScreen
                        onOpen={conversation =>
                          navigation.getParent()?.navigate('Thread', {
                            id: conversation.id,
                            name: conversation.counterpart.displayName,
                          })
                        }
                        onBrowse={() => navigation.navigate('Agenda')}
                      />
                    )}
                  </Tabs.Screen>

                  <Tabs.Screen name="Ma fiche">
                    {({ navigation }) => (
                      <PracticeProfileScreen
                        onOpenAvailability={() =>
                          navigation.getParent()?.navigate('Availability')
                        }
                      />
                    )}
                  </Tabs.Screen>
                </>
              ) : (
                <>
                  <Tabs.Screen name="Annuaire">
                    {({ navigation }) => (
                      <DirectoryScreen
                        accountName={user.displayName}
                        onOpenAccount={() =>
                          navigation.getParent()?.navigate('Account')
                        }
                        onOpenNotifications={() =>
                          navigation.getParent()?.navigate('Notifications')
                        }
                        unreadNotifications={notifCount?.count ?? 0}
                        onOpenSpecialist={(specialist: SpecialistSummary) =>
                          navigation.getParent()?.navigate('Specialist', {
                            id: specialist.id,
                            name: specialist.displayName,
                          })
                        }
                        onContact={(specialist: SpecialistSummary) =>
                          // Le bouton dit « Rendez-vous » : il ouvre la
                          // réservation, pas la fiche.
                          navigation.getParent()?.navigate('Booking', {
                            specialistId: specialist.id,
                            name: specialist.displayName,
                          })
                        }
                      />
                    )}
                  </Tabs.Screen>

                  <Tabs.Screen name="Échanges">
                    {({ navigation }) => (
                      <ConversationsScreen
                        onOpen={conversation =>
                          navigation.getParent()?.navigate('Thread', {
                            id: conversation.id,
                            name: conversation.counterpart.displayName,
                          })
                        }
                        onBrowse={() => navigation.navigate('Annuaire')}
                      />
                    )}
                  </Tabs.Screen>

                  <Tabs.Screen name="Rendez-vous">
                    {({ navigation }) => (
                      <AgendaScreen
                        onOpenSpecialist={(id: string, name: string) =>
                          navigation
                            .getParent()
                            ?.navigate('Specialist', { id, name })
                        }
                        onReschedule={appointment =>
                          navigation.getParent()?.navigate('Booking', {
                            specialistId: appointment.specialist.id,
                            name: appointment.specialist.displayName,
                            rescheduleOf: {
                              id: appointment.id,
                              startsAt: appointment.startsAt,
                            },
                          })
                        }
                        onBrowse={() => navigation.navigate('Annuaire')}
                      />
                    )}
                  </Tabs.Screen>

                  <Tabs.Screen name="Favoris">
                    {({ navigation }) => (
                      <FavoritesScreen
                        onOpenSpecialist={specialist =>
                          navigation.getParent()?.navigate('Specialist', {
                            id: specialist.id,
                            name: specialist.displayName,
                          })
                        }
                        onContact={specialist =>
                          navigation.getParent()?.navigate('Specialist', {
                            id: specialist.id,
                            name: specialist.displayName,
                          })
                        }
                      />
                    )}
                  </Tabs.Screen>
                </>
              )}
            </Tabs.Navigator>
          )}
        </Stack.Screen>

        <Stack.Screen
          name="Specialist"
          options={backOnlyOnDark}
        >
          {({ route, navigation }) => (
            <SpecialistDetailScreen
              specialistId={route.params.id}
              onBook={(specialistId: string, name: string) =>
                navigation.navigate('Booking', { specialistId, name })
              }
            />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="Thread"
          options={backOnly}
        >
          {({ route }) => (
            <ThreadScreen
              conversationId={route.params.id}
              counterpartName={route.params.name}
            />
          )}
        </Stack.Screen>

        <Stack.Screen
          name="Booking"
          options={{ headerShown: false, presentation: 'modal' }}
        >
          {({ route, navigation }) => (
            <BookingScreen
              specialistId={route.params.specialistId}
              specialistName={route.params.name}
              rescheduleOf={route.params.rescheduleOf}
              onBooked={() => {
                navigation.popTo('Tabs');
                navigation.navigate('Tabs', { screen: 'Rendez-vous' });
              }}
              onCancel={() => navigation.goBack()}
            />
          )}
        </Stack.Screen>

        <Stack.Screen
          name="Patient"
          options={backOnly}
        >
          {({ route, navigation }) => (
            <PracticePatientScreen
              parentId={route.params.parentId}
              onOpenThread={(id: string, name: string) =>
                navigation.navigate('Thread', { id, name })
              }
            />
          )}
        </Stack.Screen>

        <Stack.Screen
          name="Availability"
          options={backOnly}
        >
          {() => <PracticeAvailabilityScreen />}
        </Stack.Screen>

        <Stack.Screen
          name="Account"
          options={{ headerShown: false, presentation: 'modal' }}
        >
          {({ navigation }) => (
            <SettingsScreen
              user={user}
              onClose={() => navigation.goBack()}
              onOpenChildren={() => navigation.push('Children')}
              onOpenCalendar={() => navigation.push('Calendar')}
              onDeleteAccount={() => navigation.push('DeleteAccount')}
            />
          )}
        </Stack.Screen>

        <Stack.Screen
          name="Calendar"
          options={{ headerShown: false, presentation: 'modal' }}
        >
          {({ navigation }) => (
            <CalendarScreen user={user} onDone={() => navigation.goBack()} />
          )}
        </Stack.Screen>

        <Stack.Screen
          name="Notifications"
          options={{ headerShown: false, presentation: 'modal' }}
        >
          {({ navigation }) => (
            <NotificationsScreen
              onClose={() => navigation.goBack()}
              onOpen={notification => {
                // La cible décide de la destination ; sans cible, on ne bouge pas.
                if (notification.targetType === 'CONVERSATION') {
                  navigation.replace('Thread', {
                    id: notification.targetId ?? '',
                    name: notification.title,
                  });
                  return;
                }
                navigation.goBack();
                navigation.navigate('Tabs', {
                  screen: user.role === 'PARENT' ? 'Rendez-vous' : 'Agenda',
                });
              }}
            />
          )}
        </Stack.Screen>

        <Stack.Screen
          name="Children"
          options={{ headerShown: false, presentation: 'modal' }}
        >
          {({ navigation }) => (
            <ChildrenScreen
              onClose={() => navigation.goBack()}
              onAddChild={() => navigation.push('ChildProfile')}
            />
          )}
        </Stack.Screen>

        <Stack.Screen
          name="DeleteAccount"
          options={{ headerShown: false, presentation: 'modal' }}
        >
          {({ navigation }) => (
            <DeleteAccountScreen user={user} onClose={() => navigation.goBack()} />
          )}
        </Stack.Screen>

        <Stack.Screen
          name="ParentProfile"
          options={{ headerShown: false, presentation: 'modal' }}
        >
          {({ navigation }) => (
            <ParentProfileScreen onDone={() => navigation.goBack()} />
          )}
        </Stack.Screen>

        <Stack.Screen
          name="ChildProfile"
          options={{
            headerShown: false,
            presentation: 'fullScreenModal',
            gestureEnabled: false,
          }}
        >
          {({ navigation }) => (
            <ChildProfileScreen
              onDone={() => navigation.popTo('Tabs')}
              onSkip={() => navigation.popTo('Tabs')}
            />
          )}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  bootBox: { gap: 12, alignSelf: 'stretch' },
  bootBrand: { alignItems: 'center', gap: 22 },
  bootLogo: { width: 190, height: 96 },
  bootTitle: { ...typography.h2, color: colors.text, textAlign: 'center' },
  bootText: {
    ...typography.small,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  root: { flex: 1 },
  // Au-dessus de tout, y compris de l'en-tête de navigation.
  activity: { position: 'absolute', top: 0, left: 0, right: 0 },
  tabBar: {
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  // Cinq onglets : le libellé le plus long (« Rendez-vous ») doit tenir.
  tabLabel: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  tabBadge: {
    backgroundColor: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
});
