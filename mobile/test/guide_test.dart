import 'dart:io';
import 'package:go_router/go_router.dart';
import 'package:focus_flow/routes/scaffold_with_nav_bar.dart';
import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:focus_flow/features/guide/guide_host.dart';
import 'package:focus_flow/features/guide/guide_data.dart';
import 'package:focus_flow/features/guide/introduction.dart';
import 'package:focus_flow/features/guide/spotlight.dart';
import 'package:focus_flow/providers/nav_prefs_provider.dart';
import 'package:focus_flow/widgets/floating_dock.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:focus_flow/features/today/today_screen.dart';
import 'package:focus_flow/features/skills/skills_screen.dart';
import 'package:focus_flow/features/calendar/calendar_screen.dart';
import 'package:focus_flow/features/progress/progress_screen.dart';
import 'package:focus_flow/features/money/money_screen.dart';
import 'package:focus_flow/features/notes/notes_screen.dart';
import 'package:focus_flow/features/messages/messages_screen.dart';
import 'package:focus_flow/features/settings/settings_screen.dart';

const screens = {
  'today': TodayScreen(),
  'skills': SkillsScreen(),
  'calendar': CalendarScreen(),
  'progress': ProgressScreen(),
  'money': MoneyScreen(),
  'notes': NotesScreen(),
  'messages': MessagesScreen(),
  'settings': SettingsScreen(),
};
const pinned = [
  AppDestinations.skills,
  AppDestinations.money,
  AppDestinations.notes,
];

Future<void> mount(
  WidgetTester tester,
  String section,
  Widget screen, {
  bool reduce = true,
  String user = 'new',
  Size size = const Size(412, 860),
  double scale = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(() {
    tester.view.resetPhysicalSize();
    tester.view.resetDevicePixelRatio();
  });
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp(
        theme: ThemeData(fontFamily: 'TestRoboto'),
        home: MediaQuery(
          data: MediaQueryData(
            size: size,
            disableAnimations: reduce,
            textScaler: TextScaler.linear(scale),
          ),
          child: GuideHost(
            key: ValueKey(user),
            userId: user,
            section: section,
            pinned: pinned,
            child: screen,
          ),
        ),
      ),
    ),
  );
  await tester.pump();
  await tester.pump();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  // Use Flutter's bundled mobile font instead of the square Ahem glyphs.
  setUpAll(() async {
    final root = Platform.environment['FLUTTER_ROOT']!;
    final font = Directory('$root/bin/cache/artifacts/material_fonts')
        .listSync()
        .whereType<File>()
        .firstWhere(
          (file) => file.path.toLowerCase().endsWith('roboto-regular.ttf'),
        );
    final loader = FontLoader(
      'TestRoboto',
    )..addFont(font.readAsBytes().then((bytes) => ByteData.sublistView(bytes)));
    await loader.load();
  });
  late GuideProgress progress;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    progress = GuideProgress('new', await SharedPreferences.getInstance());
  });

  for (final entry in screens.entries) {
    testWidgets('Live ${entry.key} targets advance safely', (tester) async {
      await progress.replay(entry.key);
      await mount(tester, entry.key, entry.value);
      for (final hint in sections[entry.key]!) {
        await tester.pumpAndSettle();
        expect(find.text(hint.title), findsOneWidget);
        final target = tester.widget<Spotlight>(find.byType(Spotlight)).target;
        expect(find.byKey(target), findsOneWidget);
        final bounds = tester.getRect(find.byKey(target));
        final tip = tester.getRect(
          find
              .ancestor(
                of: find.text(hint.title),
                matching: find.byType(Material),
              )
              .first,
        );
        expect(tip.overlaps(bounds), isFalse);
        await tester.tapAt(bounds.center);
        await tester.pump();
      }
      await tester.pumpAndSettle();
      expect(find.byType(Spotlight), findsNothing);
      expect(progress.read()[entry.key], finished);
    });
  }
  testWidgets('Intro autoplay, pause, swipe and custom dock', (tester) async {
    await GuideProgress.register('new');
    int taps = 0;
    await mount(
      tester,
      'today',
      Scaffold(
        bottomNavigationBar: FloatingDock(
          items: [
            for (final item in pinned)
              DockItem(icon: item.icon, label: item.label),
            const DockItem(icon: Icons.add, label: 'More'),
          ],
          currentIndex: 0,
          onChanged: (_) => taps++,
        ),
      ),
      reduce: false,
    );
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    await tester.pump(const Duration(seconds: 8));
    expect(find.text(previews.first.$1), findsOneWidget);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    await tester.tap(find.byTooltip('Pause'));
    await tester.pump(const Duration(seconds: 6));
    expect(find.text(previews.first.$1), findsOneWidget);
    await tester.tap(find.byTooltip('Play'));
    await tester.pump();
    await tester.fling(find.byType(Introduction), const Offset(-150, 0), 500);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.text('Back'));
    await tester.pump();
    for (final preview in previews) {
      for (int frame = 0; frame < 27; frame++) {
        await tester.pump(const Duration(microseconds: 16667));
      }
      expect(find.text(preview.$1), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));
      await tester.pump();
    }
    await tester.tap(find.text('Get Started'));
    await tester.pump();
    for (final hint in navigationHints(pinned)) {
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      expect(find.text(hint.body), findsOneWidget);
      await tester.tapAt(
        tester.getCenter(
          find.byKey(tester.widget<Spotlight>(find.byType(Spotlight)).target),
        ),
      );
      await tester.pump();
    }
    expect(taps, 0);
    expect(progress.read()[navigation], finished);
    expect(find.byType(Spotlight), findsNothing);
  });
  testWidgets('Returning user, isolation, restart, back and skip', (
    tester,
  ) async {
    await GuideProgress.register('new');
    const page = Scaffold();
    await mount(tester, 'today', page, user: 'old');
    expect(find.byType(Introduction), findsNothing);
    await mount(tester, 'today', page, size: const Size(320, 560), scale: 1.6);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 6));
    expect(progress.read()[intro], 1);
    await tester.pumpWidget(const SizedBox());
    await mount(tester, 'today', page);
    expect(find.text(previews[1].$1), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(progress.read()[intro], 0);
    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();
    expect(progress.read()[intro], skipped);
    expect(progress.read()[navigation], skipped);
    await mount(tester, 'money', page);
    await tester.tap(find.text('Next'));
    await tester.pumpAndSettle();
    await mount(tester, 'skills', page);
    await mount(tester, 'money', page);
    expect(find.text('Finish'), findsOneWidget);
    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();
    expect(progress.read()['money'], skipped);
  });
  testWidgets('Settings can replay its own tutorial', (tester) async {
    await mount(tester, 'settings', const SettingsScreen());
    await tester.ensureVisible(find.text('Product tours'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Product tours'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ListTile, 'Settings'));
    await tester.pumpAndSettle();
    expect(find.text('Your account'), findsOneWidget);
  });

  testWidgets(
    'Settings replay crosses shell branches and returns to the real dock',
    (tester) async {
      tester.view.physicalSize = const Size(412, 890);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final router = GoRouter(
        initialLocation: '/settings',
        routes: [
          StatefulShellRoute.indexedStack(
            pageBuilder: (context, state, shell) => NoTransitionPage(
              key: state.pageKey,
              child: GuideHost(
                userId: 'new',
                section: state.uri.path.substring(1),
                pinned: const NavPrefs().pinnedDestinations,
                child: ScaffoldWithNavBar(navigationShell: shell),
              ),
            ),
            branches: [
              for (final id in [
                'today',
                'skills',
                'calendar',
                'progress',
                'notes',
                'money',
                'settings',
              ])
                StatefulShellBranch(
                  routes: [
                    GoRoute(path: '/$id', builder: (_, _) => screens[id]!),
                  ],
                ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp.router(
            theme: ThemeData(fontFamily: 'TestRoboto'),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(disableAnimations: true),
              child: child!,
            ),
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();
      for (final policy in ['Terms of Service', 'Privacy Policy']) {
        await tester.ensureVisible(find.text(policy));
        await tester.pumpAndSettle();
        await tester.tap(find.text(policy));
        await tester.pumpAndSettle();
        expect(find.text('Close'), findsOneWidget);
        if (policy == 'Terms of Service') {
          await tester.tap(find.text('Close'));
        } else {
          await tester.binding.handlePopRoute();
        }
        await tester.pumpAndSettle();
        expect(find.text('Close'), findsNothing);
        expect(find.byType(SettingsScreen), findsOneWidget);
      }
      await tester.tap(find.byTooltip('Back'));
      await tester.pumpAndSettle();
      expect(find.byType(TodayScreen), findsOneWidget);
      router.go('/settings');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Product tours'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Product tours'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Replay all tours'));
      await tester.pumpAndSettle();
      for (final preview in previews) {
        expect(find.text(preview.$1), findsOneWidget);
        await tester.tap(
          find.text(preview == previews.last ? 'Get Started' : 'Next'),
        );
        await tester.pumpAndSettle();
      }
      for (final hint in navigationHints(const NavPrefs().pinnedDestinations)) {
        expect(find.text(hint.body), findsOneWidget);
        final key = tester.widget<Spotlight>(find.byType(Spotlight)).target;
        await tester.tapAt(tester.getCenter(find.byKey(key)));
        await tester.pumpAndSettle();
      }
      await tester.tap(find.text('Skills').last);
      await tester.pumpAndSettle();
      expect(find.text('Choose a skill'), findsOneWidget);
      await tester.tap(find.text('Next'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Back'));
      await tester.pumpAndSettle();
      expect(find.text('Choose a skill'), findsOneWidget);
      await tester.tap(find.text('Skip'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Today').last);
      await tester.pumpAndSettle();
      expect(find.text('Your day at a glance'), findsOneWidget);
    },
  );

  testWidgets(
    'Large text, rotation, moving targets and live controls stay isolated',
    (tester) async {
      await progress.replay('money');
      var builds = 0;
      final screen = Builder(
        builder: (context) {
          builds++;
          return Scaffold(
            body: Column(
              children: [
                SizedBox(
                  key: GuideScope.anchor(context, 'expense'),
                  height: 44,
                  width: 80,
                ),
                const Spacer(),
                SizedBox(
                  key: GuideScope.anchor(context, 'spending'),
                  height: 44,
                  width: 180,
                ),
              ],
            ),
          );
        },
      );
      await mount(
        tester,
        'money',
        screen,
        size: const Size(320, 550),
        scale: 1.8,
        reduce: false,
      );
      final initial = builds;
      for (int i = 0; i < 120; i++) {
        await tester.pump(const Duration(microseconds: 8333));
      }
      expect(builds, initial);
      final firstTarget = tester
          .widget<Spotlight>(find.byType(Spotlight))
          .target;
      await tester.tapAt(tester.getCenter(find.byKey(firstTarget)));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('Where did it go?'), findsOneWidget);
      await mount(
        tester,
        'money',
        screen,
        size: const Size(620, 320),
        scale: 1.5,
      );
      await tester.pumpAndSettle();
      final key = tester.widget<Spotlight>(find.byType(Spotlight)).target;
      final bounds = tester.getRect(find.byKey(key));
      final tip = tester.getRect(
        find
            .ancestor(
              of: find.text('Where did it go?'),
              matching: find.byType(Material),
            )
            .first,
      );
      expect(tip.overlaps(bounds), isFalse);
      await tester.tapAt(bounds.center);
      await tester.pumpAndSettle();
      expect(find.byType(Spotlight), findsNothing);
    },
  );
}
