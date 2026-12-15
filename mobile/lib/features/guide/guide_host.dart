import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/theme/oled_theme.dart';
import '../../providers/auth_provider.dart';
import '../../providers/nav_prefs_provider.dart';
import 'guide_data.dart';
import 'introduction.dart';
import 'spotlight.dart';

class GuideScope extends InheritedWidget {
  const GuideScope._(this._host, this.active, {required super.child});
  final bool active;

  static bool isActive(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<GuideScope>()?.active ?? false;
  final _GuideHostState _host;

  static GlobalKey? anchor(BuildContext context, String name) => context
      .dependOnInheritedWidgetOfExactType<GuideScope>()
      ?._host
      ._anchor(name);

  static Future<void> choose(BuildContext context) async {
    final host = context.getInheritedWidgetOfExactType<GuideScope>()?._host;
    if (host == null) return;
    final id = await showModalBottomSheet<String>(
      context: context,
      useRootNavigator: true,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: OledTheme.cardElevated,
      showDragHandle: true,
      builder: (sheet) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            for (final item in {
              'all': 'Replay all tours',
              intro: 'Welcome',
              navigation: 'Navigation',
              for (final section in sections.keys)
                section: AppDestinations.byId(section)!.label,
            }.entries)
              ListTile(
                leading: Icon(
                  AppDestinations.byId(item.key)?.icon ??
                      Icons.play_circle_outline_rounded,
                  color: OledTheme.accent,
                ),
                title: Text(
                  item.value,
                  style: const TextStyle(color: OledTheme.textPrimary),
                ),
                onTap: () => Navigator.pop(sheet, item.key),
              ),
          ],
        ),
      ),
    );
    if (id != null && host.mounted && context.mounted) await host._replay(id);
  }

  @override
  bool updateShouldNotify(GuideScope oldWidget) =>
      oldWidget._host != _host || oldWidget.active != active;
}

/// Lives outside the branch navigators so tab state stays mounted under a tour.
class AppGuide extends ConsumerWidget {
  const AppGuide({required this.child, required this.section, super.key});
  final String section;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final userId = ref.watch(currentUserIdProvider);
    if (userId == null) return child;
    return GuideHost(
      key: ValueKey(userId),
      userId: userId,
      section: section,
      pinned: ref.watch(navPrefsProvider).pinnedDestinations,
      child: child,
    );
  }
}

class GuideHost extends StatefulWidget {
  const GuideHost({
    required this.userId,
    required this.section,
    required this.pinned,
    required this.child,
    super.key,
  });
  final String userId, section;
  final List<AppDestination> pinned;
  final Widget child;

  @override
  State<GuideHost> createState() => _GuideHostState();
}

class _GuideHostState extends State<GuideHost> {
  final _keys = <String, GlobalKey>{};
  GlobalKey _anchor(String name) =>
      _keys.putIfAbsent(name, () => GlobalKey(debugLabel: name));
  GuideProgress? _progress;
  String? _id;
  int _index = 0;

  @override
  void initState() {
    super.initState();
    GuideProgress.enrolled.addListener(_onRegistered);
    _load();
  }

  Future<void> _load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted) return;
      _progress = GuideProgress(widget.userId, prefs);
      setState(_select);
    } catch (_) {
      // Keep the app usable if the platform store is unavailable.
    }
  }

  void _onRegistered() {
    if (GuideProgress.enrolled.value == widget.userId) setState(_select);
  }

  @override
  void dispose() {
    GuideProgress.enrolled.removeListener(_onRegistered);
    super.dispose();
  }

  @override
  void didUpdateWidget(GuideHost oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.section != oldWidget.section) _select();
  }

  void _select() {
    _id = null;
    final values = _progress?.read() ?? {};
    for (final id in [
      if (widget.section == 'today') ...[intro, navigation],
      widget.section,
    ]) {
      final step = values[id];
      if (step != null && step >= 0) {
        _id = id;
        _index = step;
        break;
      }
    }
  }

  Future<void> _replay(String id) async {
    await _progress?.replay(id);
    if (!mounted) return;
    if (id == 'messages') {
      context.push('/messages');
    } else if (id == widget.section) {
      setState(_select);
    } else {
      context.go(sections.containsKey(id) ? '/$id' : '/today');
    }
  }

  void _move(int step, {bool automatic = false}) {
    if (_id == null) return;
    if (!automatic) HapticFeedback.selectionClick();
    final id = _id!;
    final updates = {id: step};
    final hasNavigation = (_progress!.read()[navigation] ?? finished) >= 0;
    if (id == intro && step == skipped && hasNavigation) {
      updates[navigation] = skipped;
    }
    unawaited(_progress!.update(updates));
    setState(() {
      if (step >= 0) {
        _index = step;
      } else if (id == intro && step == finished && hasNavigation) {
        _select();
      } else {
        // Don’t stack another tutorial on top of the navigation tour.
        _id = null;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final id = _id;
    final active = id != null;
    final hints = id == navigation
        ? navigationHints(widget.pinned)
        : sections[id];
    final count = hints?.length ?? previews.length;
    final index = _index.clamp(0, count - 1);
    void next({bool automatic = false}) =>
        _move(index == count - 1 ? finished : index + 1, automatic: automatic);
    void back() => _move(index == 0 ? skipped : index - 1);
    void skip() => _move(skipped);
    final reduce =
        MediaQuery.disableAnimationsOf(context) ||
        MediaQuery.accessibleNavigationOf(context);
    return GuideScope._(
      this,
      active,
      child: PopScope(
        canPop: !active,
        onPopInvokedWithResult: (popped, _) {
          if (!popped && active) back();
        },
        child: Stack(
          fit: StackFit.expand,
          children: [
            ExcludeFocus(
              excluding: active,
              child: ExcludeSemantics(
                excluding: active,
                child: IgnorePointer(ignoring: active, child: widget.child),
              ),
            ),
            if (active)
              Positioned.fill(
                child: Material(
                  type: MaterialType.transparency,
                  child: hints == null
                      ? Introduction(
                          index: index,
                          reduce: reduce,
                          onNext: next,
                          onBack: back,
                          onSkip: skip,
                        )
                      : TweenAnimationBuilder<double>(
                          key: ValueKey(id),
                          tween: Tween(begin: reduce ? 1.0 : 0.0, end: 1),
                          duration: reduce
                              ? Duration.zero
                              : const Duration(milliseconds: 240),
                          curve: Curves.easeOutCubic,
                          builder: (_, value, child) =>
                              Opacity(opacity: value, child: child),
                          child: Spotlight(
                            index: index,
                            count: count,
                            hint: hints[index],
                            target: _anchor(hints[index].target),
                            reduce: reduce,
                            onNext: next,
                            onBack: back,
                            onSkip: skip,
                          ),
                        ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
