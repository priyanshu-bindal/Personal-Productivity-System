import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../providers/nav_prefs_provider.dart';

typedef Hint = ({String target, String title, String body});

const sections = <String, List<Hint>>{
  'today': [
    (
      target: 'ring',
      title: 'Your day at a glance',
      body: 'This ring fills as you finish your scheduled practice.',
    ),
    (
      target: 'sessions',
      title: 'Check off a session',
      body:
          'Tap Complete after practice. If the list is empty, add a practice day in Skills.',
    ),
  ],
  'skills': [
    (
      target: 'addSkill',
      title: 'Choose a skill',
      body: 'Tap Add Skill, name it and choose how long to practise.',
    ),
    (
      target: 'skillsList',
      title: 'Make it a routine',
      body:
          'Pick practice days and tap Create Skill. Your sessions will appear in Today on those days.',
    ),
  ],
  'calendar': [
    (
      target: 'period',
      title: 'Zoom out',
      body: 'Switch between Week and Month to see what’s coming up.',
    ),
    (
      target: 'dates',
      title: 'Find your way back',
      body:
          'Use the arrows to browse, then tap the date in the middle to return to today.',
    ),
  ],
  'progress': [
    (
      target: 'week',
      title: 'See your week',
      body:
          'Compare completed sessions with your plan and see how much time you spent learning.',
    ),
    (
      target: 'streak',
      title: 'Keep it going',
      body:
          'Consistency shows the share of sessions you finished this week. Current Streak shows your longest active skill streak.',
    ),
  ],
  'money': [
    (
      target: 'expense',
      title: 'Log a purchase',
      body: 'Tap Add, enter the amount and category, then tap Add Expense.',
    ),
    (
      target: 'spending',
      title: 'Where did it go?',
      body:
          'Check your balance in Overview, find a purchase in Expenses or compare Categories.',
    ),
  ],
  'notes': [
    (
      target: 'note',
      title: 'Save an idea',
      body: 'Tap the plus to write a note and add tags you’ll remember.',
    ),
    (
      target: 'findNote',
      title: 'Find it again',
      body: 'Search for a title, a phrase from the note or a tag.',
    ),
  ],
  'messages': [
    (
      target: 'chat',
      title: 'Start a conversation',
      body:
          'Tap New Chat and enter the other person’s five-character Focus ID.',
    ),
    (
      target: 'findChat',
      title: 'Pick up a conversation',
      body: 'Search your conversations here, then tap a result to open it.',
    ),
  ],
  'settings': [
    (
      target: 'profile',
      title: 'Your account',
      body: 'Manage your profile and find your Focus ID here.',
    ),
    (
      target: 'guides',
      title: 'Need a refresher?',
      body:
          'Come back here to replay the welcome or any one of these short tours.',
    ),
  ],
};

const _dockTips = {
  'today': 'Open Today to check off the practice you planned.',
  'skills': 'Add a skill here to schedule regular practice.',
  'calendar': 'Browse your schedule by week or month.',
  'progress': 'Look back at your learning time and streaks.',
  'notes': 'Write down ideas and find them later by tag.',
  'money': 'Log expenses and check your budget.',
  'settings': 'Manage your profile, reminders and tours.',
};

List<Hint> navigationHints(List<AppDestination> pinned) => [
  for (final tab in pinned)
    (
      target: 'dock-${tab.label}',
      title: tab.label,
      body: _dockTips[tab.id] ?? tab.subtitle,
    ),
  (
    target: 'dock-More',
    title: 'More',
    body:
        'Open the full menu for Money, Notes, Messages and Settings. You can also change your pinned tabs here.',
  ),
];

const intro = 'intro', navigation = 'navigation';
const finished = -1, skipped = -2;

/// Missing keys opt existing accounts out. Non-negative values resume a step.
/// One local snapshot keeps intro and navigation transitions atomic.
class GuideProgress {
  GuideProgress(this.userId, this._prefs);
  final String userId;
  final SharedPreferences _prefs;
  String get _key => 'focusflow.guides.v1.$userId';
  static final enrolled = ValueNotifier<String?>(null);

  Map<String, int> read() {
    try {
      return Map<String, int>.from(
        jsonDecode(_prefs.getString(_key) ?? '{}') as Map,
      );
    } catch (_) {
      return {};
    }
  }

  Future<void> update(Map<String, int> changes) async {
    try {
      await _prefs.setString(_key, jsonEncode({...read(), ...changes}));
    } catch (_) {
      // Local storage failures must never block sign-up or navigation.
    }
  }

  Future<void> replay(String id) => update(
    id == 'all'
        ? {
            intro: 0,
            navigation: 0,
            for (final section in sections.keys) section: 0,
          }
        : {id: 0},
  );

  static Future<void> register(String userId) async {
    try {
      final progress = GuideProgress(
        userId,
        await SharedPreferences.getInstance(),
      );
      if (!progress._prefs.containsKey(progress._key)) {
        await progress.replay('all');
        enrolled.value = userId;
      }
    } catch (_) {
      // Preferences may be unavailable on this device.
    }
  }
}
