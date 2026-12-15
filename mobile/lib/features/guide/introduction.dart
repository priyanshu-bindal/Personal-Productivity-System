import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../../core/theme/oled_theme.dart';
import '../auth_v2/widgets/auth_logo_v2.dart';

const previews = [
  (
    'Welcome to FocusFlow',
    'Make room for a little practice every day.',
    OledTheme.accent,
  ),
  (
    'Start with a skill',
    'Choose what to learn and when to practise.',
    OledTheme.cyan,
  ),
  (
    'One session at a time',
    'Mark practice complete to fill your daily ring.',
    OledTheme.emerald,
  ),
  (
    'Track your spending',
    'Log a purchase and see how your spending changes.',
    OledTheme.accent,
  ),
  (
    'Build a streak',
    'Keep showing up and watch your progress grow.',
    OledTheme.amber,
  ),
  (
    'Your day is ready',
    'Let’s take a quick look around Today.',
    OledTheme.accent,
  ),
];

class Introduction extends StatefulWidget {
  const Introduction({
    super.key,
    required this.index,
    required this.reduce,
    required this.onNext,
    required this.onBack,
    required this.onSkip,
  });
  final int index;
  final bool reduce;
  final void Function({bool automatic}) onNext;
  final VoidCallback onBack, onSkip;

  @override
  State<Introduction> createState() => _IntroductionState();
}

class _IntroductionState extends State<Introduction>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  late final _clock =
      AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 4300),
        animationBehavior: AnimationBehavior.preserve,
      )..addStatusListener((status) {
        if (status == AnimationStatus.completed && !widget.reduce && !_last) {
          widget.onNext(automatic: true);
        }
      });
  // Freeze the outgoing card while it fades. Only the incoming demo follows
  // the new page's clock, even if the user swipes several times quickly.
  late ProxyAnimation _demoClock = ProxyAnimation(_clock);
  bool _paused = false;
  bool _foreground = true;
  double _drag = 0;
  bool get _last => widget.index == previews.length - 1;
  Duration get _duration =>
      widget.reduce ? Duration.zero : const Duration(milliseconds: 300);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _play();
  }

  void _play() {
    if (widget.reduce || _paused || !_foreground || _last) {
      _clock.stop();
    } else {
      _clock.forward();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    _play();
  }

  @override
  void didUpdateWidget(Introduction oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.index != widget.index || oldWidget.reduce != widget.reduce) {
      _demoClock.parent = AlwaysStoppedAnimation(_clock.value);
      _demoClock = ProxyAnimation(_clock);
      _clock.reset();
      _play();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _clock.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final index = widget.index;
    final (title, body, tint) = previews[index];
    return Material(
      color: OledTheme.bg,
      child: SafeArea(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onHorizontalDragStart: (_) {
            _drag = 0;
            _clock.stop();
          },
          onHorizontalDragUpdate: (d) => _drag += d.delta.dx,
          onHorizontalDragCancel: _play,
          onHorizontalDragEnd: (d) {
            final distance = _drag + d.velocity.pixelsPerSecond.dx * 0.08;
            if (distance < -40) {
              widget.onNext();
            } else if (distance > 40 && index > 0) {
              widget.onBack();
            } else {
              _play();
            }
          },
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 500),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 20,
                  vertical: 8,
                ),
                child: Column(
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Row(
                            children: [
                              for (int i = 0; i < previews.length; i++)
                                Expanded(
                                  child: Padding(
                                    padding: const EdgeInsets.only(right: 5),
                                    child:
                                        i == index && !widget.reduce && !_last
                                        ? AnimatedBuilder(
                                            animation: _clock,
                                            builder: (_, _) =>
                                                _bar(_clock.value, tint),
                                          )
                                        : _bar(i <= index ? 1 : 0, tint),
                                  ),
                                ),
                            ],
                          ),
                        ),
                        if (!widget.reduce && !_last)
                          IconButton(
                            tooltip: _paused ? 'Play' : 'Pause',
                            color: OledTheme.textSecondary,
                            onPressed: () {
                              setState(() => _paused = !_paused);
                              _play();
                            },
                            icon: Icon(
                              _paused
                                  ? Icons.play_arrow_rounded
                                  : Icons.pause_rounded,
                              size: 20,
                            ),
                          ),
                        TextButton(
                          onPressed: widget.onSkip,
                          child: const Text(
                            'Skip',
                            style: TextStyle(color: OledTheme.textSecondary),
                          ),
                        ),
                      ],
                    ),
                    Expanded(
                      child: LayoutBuilder(
                        builder: (context, c) {
                          return SingleChildScrollView(
                            child: ConstrainedBox(
                              constraints: BoxConstraints(
                                minHeight: c.maxHeight,
                              ),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  _previewCard(c, index, tint),
                                  const SizedBox(height: 18),
                                  Semantics(
                                    liveRegion: true,
                                    container: true,
                                    label:
                                        '${index + 1} of ${previews.length}. $title. $body',
                                    excludeSemantics: true,
                                    child: AnimatedSwitcher(
                                      duration: _duration,
                                      child: Column(
                                        key: ValueKey(index),
                                        children: [
                                          Text(
                                            title,
                                            textAlign: TextAlign.center,
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w800,
                                              fontSize: 28,
                                              letterSpacing: -0.8,
                                              color: OledTheme.textPrimary,
                                            ),
                                          ),
                                          const SizedBox(height: 10),
                                          Text(
                                            body,
                                            textAlign: TextAlign.center,
                                            style: const TextStyle(
                                              color: OledTheme.textSecondary,
                                              fontSize: 16,
                                              height: 1.45,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 24),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                    Row(
                      children: [
                        if (index > 0) ...[
                          TextButton(
                            onPressed: widget.onBack,
                            child: const Text(
                              'Back',
                              style: TextStyle(color: OledTheme.textPrimary),
                            ),
                          ),
                          const SizedBox(width: 12),
                        ],
                        Expanded(
                          child: FilledButton(
                            style: FilledButton.styleFrom(
                              backgroundColor: OledTheme.accent,
                              foregroundColor: Colors.black,
                              minimumSize: const Size(0, 52),
                              textStyle: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            onPressed: widget.onNext,
                            child: Text(_last ? 'Get Started' : 'Next'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _previewCard(BoxConstraints c, int index, Color tint) =>
      ExcludeSemantics(
        child: RepaintBoundary(
          child: AnimatedContainer(
            duration: _duration,
            curve: Curves.easeOutCubic,
            width: double.infinity,
            height: c.maxHeight.clamp(180, 320),
            decoration: BoxDecoration(
              gradient: RadialGradient(
                colors: [tint.withValues(alpha: 0.15), OledTheme.bg],
                radius: 0.55,
              ),
            ),
            child: Center(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: MediaQuery.withNoTextScaling(
                  child: AnimatedContainer(
                    duration: _duration,
                    curve: Curves.easeOutCubic,
                    width: index == 0 || _last ? 256 : 300,
                    height: 178,
                    decoration: BoxDecoration(
                      color: OledTheme.card,
                      borderRadius: BorderRadius.circular(
                        index == 0 || _last ? 40 : 25,
                      ),
                      border: Border.all(color: tint.withValues(alpha: 0.38)),
                    ),
                    child: AnimatedSwitcher(
                      duration: _duration,
                      child: _Demo(
                        key: ValueKey(index),
                        index: index,
                        clock: _demoClock,
                        still:
                            widget.reduce ||
                            _last ||
                            (_paused && _clock.value == 0),
                        tint: tint,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      );

  Widget _bar(double value, Color color) => LinearProgressIndicator(
    value: value,
    color: color,
    backgroundColor: OledTheme.borderHighlight,
    minHeight: 4,
    borderRadius: BorderRadius.circular(4),
  );
}

/// All examples are presentation-only. No session, chat or expense providers.
class _Demo extends StatelessWidget {
  const _Demo({
    super.key,
    required this.index,
    required this.clock,
    required this.still,
    required this.tint,
  });
  final int index;
  final Animation<double> clock;
  final bool still;
  final Color tint;

  Widget _label(
    String text, {
    Color color = OledTheme.textPrimary,
    double size = 16,
  }) => Text(
    text,
    style: TextStyle(
      fontSize: size,
      fontWeight: FontWeight.w700,
      color: color,
      letterSpacing: -0.2,
    ),
  );

  Widget _chip(Widget child, Color color) => Container(
    padding: const EdgeInsets.all(9),
    decoration: BoxDecoration(
      color: color.withValues(alpha: 0.14),
      borderRadius: BorderRadius.circular(13),
    ),
    child: child,
  );

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: clock,
    builder: (_, _) {
      final t = still ? 1.0 : clock.value;
      double phase(double start, double length) =>
          Curves.easeOutCubic.transform(((t - start) / length).clamp(0.0, 1.0));
      final done = t > 0.48;
      final p = phase(0.48, 0.35);
      final float = still ? 0.0 : 5 * math.sin(t * math.pi * 2);
      Widget row(IconData icon, String title, String detail) => Row(
        children: [
          _chip(Icon(icon, color: tint, size: 22), tint),
          const SizedBox(width: 12),
          Expanded(child: _label(title)),
          _label(detail, color: tint, size: 14),
        ],
      );
      Widget days(int count) => Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          for (int i = 0; i < 7; i++)
            CircleAvatar(
              radius: 15,
              backgroundColor: i < count ? tint : OledTheme.subtleSurface,
              child: _label(
                'MTWTFSS'[i],
                size: 12,
                color: i < count ? Colors.black : OledTheme.textSecondary,
              ),
            ),
        ],
      );
      if (index == 0 || index == 5) {
        return Stack(
          alignment: Alignment.center,
          children: [
            for (final (icon, x, y, color) in [
              (Icons.check_rounded, -0.75, -0.68, OledTheme.emerald),
              (
                Icons.local_fire_department_rounded,
                0.75,
                0.65,
                OledTheme.amber,
              ),
              (Icons.calendar_month_rounded, 0.74, -0.68, OledTheme.violet),
              (
                Icons.account_balance_wallet_outlined,
                -0.74,
                0.65,
                OledTheme.cyan,
              ),
            ])
              Align(
                alignment: Alignment(x, y),
                child: Transform.translate(
                  offset: Offset(0, float * x),
                  child: Transform.scale(
                    scale: phase(0.09, 0.21),
                    child: _chip(Icon(icon, color: color, size: 19), color),
                  ),
                ),
              ),
            Transform.scale(
              scale: Curves.easeOutBack.transform((t * 6).clamp(0, 1)),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SizedBox.square(
                    dimension: 40,
                    child: CustomPaint(painter: FocusMarkPainter()),
                  ),
                  _label('FocusFlow', size: 20),
                ],
              ),
            ),
          ],
        );
      }
      return Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
          children: switch (index) {
            1 => [
              row(
                Icons.menu_book_rounded,
                'Guitar'.substring(0, (6 * phase(0, 0.35)).round()),
                '30 min',
              ),
              days((3 * phase(0.24, 0.36)).round()),
              _chip(
                _label(
                  t > 0.68 ? '✓   Skill created' : '+   Create Skill',
                  color: tint,
                  size: 14,
                ),
                tint,
              ),
            ],
            2 => [
              Row(
                children: [
                  SizedBox.square(
                    dimension: 60,
                    child: Stack(
                      alignment: Alignment.center,
                      fit: StackFit.expand,
                      children: [
                        CircularProgressIndicator(
                          value: p,
                          color: tint,
                          strokeWidth: 5,
                          strokeCap: StrokeCap.round,
                          backgroundColor: OledTheme.borderHighlight,
                        ),
                        Center(
                          child: _label('${(100 * p).round()}%', size: 14),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 20),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _label('Today'),
                      _label(
                        '${(30 * p).round()} minutes',
                        color: OledTheme.textSecondary,
                        size: 14,
                      ),
                    ],
                  ),
                ],
              ),
              row(
                done ? Icons.check_rounded : Icons.music_note_rounded,
                'Guitar',
                done ? 'Done' : 'Complete',
              ),
            ],
            3 => [
              Transform.translate(
                offset: Offset(0, 8 * (1 - phase(0, 0.2))),
                child: row(
                  Icons.restaurant_rounded,
                  'Lunch',
                  done ? '− ₹120' : '+ Add',
                ),
              ),
              SizedBox(
                height: 64,
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    for (int i = 0; i < 7; i++)
                      Container(
                        width: 19,
                        height:
                            4 +
                            [28, 45, 21, 36, 15, 32, 59][i] *
                                (i == 6 ? p : phase(i * 0.045, 0.24)),
                        decoration: BoxDecoration(
                          color: i == 6 ? tint : tint.withValues(alpha: 0.38),
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                  ],
                ),
              ),
            ],
            _ => [
              row(
                Icons.local_fire_department_rounded,
                'Current Streak',
                '${(5 * phase(0, 0.78)).round()} days',
              ),
              days((5 * phase(0, 0.78)).round()),
              LinearProgressIndicator(
                value: phase(0, 0.78) * 5 / 7,
                color: tint,
                backgroundColor: OledTheme.borderHighlight,
                borderRadius: BorderRadius.circular(4),
              ),
            ],
          },
        ),
      );
    },
  );
}
