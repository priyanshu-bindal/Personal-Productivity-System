import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../../core/theme/oled_theme.dart';
import '../../core/theme/app_motion.dart';
import 'guide_data.dart';

class Spotlight extends StatefulWidget {
  const Spotlight({
    super.key,
    required this.target,
    required this.hint,
    required this.index,
    required this.count,
    required this.reduce,
    required this.onNext,
    required this.onBack,
    required this.onSkip,
  });
  final GlobalKey target;
  final Hint hint;
  final int index, count;
  final bool reduce;
  final VoidCallback onNext, onBack, onSkip;

  @override
  State<Spotlight> createState() => _SpotlightState();
}

class _SpotlightState extends State<Spotlight>
    with SingleTickerProviderStateMixin {
  Rect? _rect;
  bool _revealed = false;
  late final _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1050),
  );

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback(_measure);
    _motion();
  }

  void _motion() {
    if (widget.reduce) {
      _pulse.stop();
    } else {
      _pulse.repeat(reverse: true);
    }
  }

  @override
  void didUpdateWidget(Spotlight oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.target != widget.target) _revealed = false;
    if (oldWidget.reduce != widget.reduce) _motion();
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  // Observe frames already produced by layout/animation without scheduling a ticker
  // for geometry. Both boxes share the same coordinate space even on pushed routes.
  void _measure(Duration time) {
    if (!mounted) return;
    WidgetsBinding.instance.addPostFrameCallback(_measure);
    final target = widget.target.currentContext;
    final box = target?.findRenderObject();
    final overlay = context.findRenderObject() as RenderBox;
    Rect? next;
    if (target != null &&
        box is RenderBox &&
        box.attached &&
        box.hasSize &&
        !box.size.isEmpty) {
      final bounds = MatrixUtils.transformRect(
        box.getTransformTo(overlay),
        Offset.zero & box.size,
      );
      final safe = MediaQuery.paddingOf(
        context,
      ).deflateRect(Offset.zero & overlay.size);
      if (bounds.isFinite) {
        if (!_revealed &&
            (bounds.top < safe.top || bounds.bottom > safe.bottom - 96) &&
            Scrollable.maybeOf(target) != null) {
          _revealed = true;
          Scrollable.ensureVisible(
            target,
            alignment: 0.25,
            duration: widget.reduce
                ? Duration.zero
                : const Duration(milliseconds: 260),
            curve: Curves.easeOutCubic,
          );
        }
        final visible = bounds.inflate(4).intersect(safe);
        if (!visible.isEmpty && visible.height < safe.height * 0.66) {
          next = visible;
        }
      }
    }
    if (next != _rect) setState(() => _rect = next);
  }

  @override
  Widget build(BuildContext context) {
    final rect = _rect;
    final duration = widget.reduce ? Duration.zero : AppMotion.standard;
    return LayoutBuilder(
      builder: (context, limits) {
        final safe = MediaQuery.paddingOf(
          context,
        ).deflateRect(Offset.zero & limits.biggest);
        final above =
            rect != null && rect.top - safe.top > safe.bottom - rect.bottom;
        final width = math.min(352.0, math.max(1.0, safe.width - 24));
        final left = ((rect?.center.dx ?? safe.center.dx) - width / 2).clamp(
          safe.left + 12,
          math.max(safe.left + 12, safe.right - width - 12),
        );
        final space = rect == null
            ? safe.height
            : above
            ? rect.top - safe.top
            : safe.bottom - rect.bottom;
        final canShow = space > 100 && rect != null;
        final maxHeight = (canShow ? space : safe.height) - 24;
        final tip = ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: math.max(1, maxHeight),
            maxWidth: width,
          ),
          child: Material(
            color: OledTheme.cardElevated,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(22),
              side: const BorderSide(color: OledTheme.borderHighlight),
            ),
            child: SingleChildScrollView(
              key: ValueKey(widget.index),
              padding: const EdgeInsets.fromLTRB(18, 16, 18, 12),
              child: Semantics(
                liveRegion: true,
                container: true,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            widget.hint.title,
                            style: const TextStyle(
                              fontSize: 19,
                              fontWeight: FontWeight.w700,
                              color: OledTheme.textPrimary,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          '${widget.index + 1} / ${widget.count}',
                          style: const TextStyle(
                            color: OledTheme.cyan,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      widget.hint.body,
                      style: const TextStyle(
                        fontSize: 15,
                        height: 1.38,
                        color: OledTheme.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        TextButton(
                          onPressed: widget.onSkip,
                          child: const Text(
                            'Skip',
                            style: TextStyle(color: OledTheme.textSecondary),
                          ),
                        ),
                        if (widget.index > 0)
                          TextButton(
                            onPressed: widget.onBack,
                            child: const Text(
                              'Back',
                              style: TextStyle(color: OledTheme.textPrimary),
                            ),
                          ),
                        FilledButton(
                          onPressed: widget.onNext,
                          style: FilledButton.styleFrom(
                            backgroundColor: OledTheme.accent,
                            foregroundColor: Colors.black,
                          ),
                          child: Text(
                            widget.index == widget.count - 1
                                ? 'Finish'
                                : 'Next',
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
        return Stack(
          fit: StackFit.expand,
          children: [
            if (!canShow)
              const ColoredBox(color: Color(0xBD000000))
            else ...[
              RepaintBoundary(
                child: TweenAnimationBuilder<Rect?>(
                  tween: RectTween(begin: rect, end: rect),
                  duration: duration,
                  curve: Curves.easeOutCubic,
                  builder: (_, value, _) =>
                      CustomPaint(painter: _Mask(value!, _pulse)),
                ),
              ),
              Positioned.fromRect(
                rect: rect,
                child: Semantics(
                  button: true,
                  label: 'Continue from ${widget.hint.title}',
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: widget.onNext,
                  ),
                ),
              ),
            ],
            if (!canShow)
              SafeArea(child: Center(child: tip))
            else
              AnimatedPositioned(
                key: ValueKey(above),
                duration: duration,
                curve: Curves.easeOutCubic,
                left: left.toDouble(),
                width: width,
                bottom: above ? limits.maxHeight - rect.top + 12 : null,
                top: above ? null : rect.bottom + 12,
                child: TweenAnimationBuilder<double>(
                  key: ValueKey(widget.index),
                  tween: Tween(begin: widget.reduce ? 1.0 : 0.96, end: 1),
                  duration: duration,
                  curve: Curves.easeOutBack,
                  child: tip,
                  builder: (_, scale, child) => Transform.scale(
                    alignment: above
                        ? Alignment.bottomCenter
                        : Alignment.topCenter,
                    scale: scale,
                    child: child,
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _Mask extends CustomPainter {
  _Mask(this.rect, this.pulse) : super(repaint: pulse);
  final Rect rect;
  final Animation<double> pulse;

  @override
  void paint(Canvas canvas, Size size) {
    final cutout = RRect.fromRectAndRadius(rect, const Radius.circular(16));
    canvas.drawPath(
      Path()
        ..fillType = PathFillType.evenOdd
        ..addRect(Offset.zero & size)
        ..addRRect(cutout),
      Paint()..color = const Color(0xBD000000),
    );
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6
      ..color = OledTheme.accent;
    canvas.drawRRect(cutout, line);
    canvas.drawRRect(
      cutout.inflate(2 + 4 * pulse.value),
      line
        ..color = OledTheme.accent.withValues(alpha: 0.28 * (1 - pulse.value)),
    );
  }

  @override
  bool shouldRepaint(_Mask oldDelegate) =>
      oldDelegate.rect != rect || oldDelegate.pulse != pulse;
}
