import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

void dismissKeyboard() {
  FocusManager.instance.primaryFocus?.unfocus();
  SystemChannels.textInput.invokeMethod<void>('TextInput.hide');
}

/// Keep the form and its draft open when Back is delivered with the IME visible.
class KeyboardBackScope<T> extends StatelessWidget {
  const KeyboardBackScope({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final visible = MediaQuery.viewInsetsOf(context).bottom > 0;
    return PopScope<T>(
      canPop: !visible,
      onPopInvokedWithResult: (popped, _) {
        if (!popped && visible) dismissKeyboard();
      },
      child: child,
    );
  }
}
