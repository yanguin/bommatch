// MainActivity JavaBridge 线程安全回归：源码契约 + 编译字节码契约 + JVM 行为实测
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = __dirname;
const SRC = path.join(ROOT, 'android/app/src/main/java/com/viiyong/bommatch/MainActivity.java');
const CLASSES = path.join(ROOT, 'android/app/build/intermediates/javac/debug/compileDebugJavaWithJavac/classes');
const JDK = process.env.JAVA_HOME || 'C:\\Users\\yangu\\android-tools\\jdk-17.0.21.1+2';
const JAVAC = path.join(JDK, 'bin', 'javac.exe');
const JAVA = path.join(JDK, 'bin', 'java.exe');
const JAVAP = path.join(JDK, 'bin', 'javap.exe');
const ANDROID_JAR = 'C:\\Users\\yangu\\android-tools\\android-sdk\\platforms\\android-34\\android.jar';
const WEBKIT_JAR = 'C:\\Users\\yangu\\.gradle\\caches\\8.9\\transforms\\d108170d553ec26725d2fe7278ec7d26\\transformed\\webkit-1.11.0\\jars\\classes.jar';

let pass = 0, fail = 0;
function check(cond, label) {
  if (cond) { pass++; console.log('PASS', label); }
  else { fail++; console.log('FAIL', label); }
}

const src = fs.readFileSync(SRC, 'utf8');
const bridgeBlock = src.slice(src.indexOf('private class FileBridge'));
const originFn = src.slice(src.indexOf('private boolean isTrustedOriginFromBridge()'), src.indexOf('/** 异常文案压成单行'));

check(/private boolean isTrustedOriginFromBridge\(\)/.test(src) &&
      /if \(Looper\.myLooper\(\) == Looper\.getMainLooper\(\)\) return isTrustedOrigin\(\);/.test(originFn),
      '[源码] 桥来源校验先判主线程再直接调用 isTrustedOrigin');
check(/runOnUiThread\(/.test(originFn) && /CountDownLatch/.test(originFn) && /latch\.await\(/.test(originFn),
      '[源码] 桥来源校验切主线程取 URL 并同步等待');
check(!/[^A-Za-z]web\./.test(bridgeBlock),
      '[源码] @JavascriptInterface 桥类内无直接 WebView 方法调用');
check((bridgeBlock.match(/isTrustedOriginFromBridge\(\)/g) || []).length === 2,
      '[源码] pickSpecSave 与 saveFile 均走线程安全来源校验');
check((src.match(/briefErr\(/g) || []).length >= 5 &&
      !/保存参数无效：" \+ e\.getMessage\(\)/.test(src),
      '[源码] 所有桥错误出口使用 briefErr 单行化');

if (fs.existsSync(path.join(CLASSES, 'com/viiyong/bommatch/MainActivity.class'))) {
  const cp = [CLASSES, ANDROID_JAR, WEBKIT_JAR].join(';');
  const bridgeBc = execFileSync(JAVAP, ['-c', '-p', '-cp', cp, 'com.viiyong.bommatch.MainActivity$FileBridge'], { encoding: 'utf8' });
  const mainBc = execFileSync(JAVAP, ['-c', '-p', '-cp', cp, 'com.viiyong.bommatch.MainActivity'], { encoding: 'utf8' });
  check(!/WebView\.getUrl/.test(bridgeBc) && (bridgeBc.match(/isTrustedOriginFromBridge/g) || []).length >= 2,
        '[字节码] FileBridge 不直接调用 WebView.getUrl，均委托线程安全方法');
  check(/getMainLooper/.test(mainBc) && /CountDownLatch/.test(mainBc) && /runOnUiThread/.test(mainBc),
        '[字节码] isTrustedOriginFromBridge 含主线程判定、切线程与同步闸');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bommatch-jt-'));
  const javaSrc = path.join(tmp, 'BridgeStaticTest.java');
  fs.writeFileSync(javaSrc, [
    'import java.lang.reflect.Method;',
    'public class BridgeStaticTest {',
    '  public static void main(String[] a) throws Exception {',
    '    Method m = Class.forName("com.viiyong.bommatch.MainActivity").getDeclaredMethod("briefErr", Throwable.class);',
    '    m.setAccessible(true);',
    '    Object[] cases = {',
    '      new IllegalStateException("java.lang.Throwable: A WebView method was called\\n\\tat a.b.C\\n\\tat d.e.F"),',
    '      new RuntimeException((String) null),',
    '      new RuntimeException("X".repeat(300))',
    '    };',
    '    for (Object o : cases) {',
    '      String s = (String) m.invoke(null, o);',
    '      if (s.contains("\\n") || s.contains("\\r") || s.contains("\\t") || s.length() > 160)',
    '        throw new AssertionError("briefErr: " + s);',
    '    }',
    '    System.out.println("JVM_BRIEF_ERR_OK");',
    '  }',
    '}'
  ].join('\n'), 'utf8');
  execFileSync(JAVAC, ['-cp', cp, '-d', tmp, javaSrc], { encoding: 'utf8' });
  const out = execFileSync(JAVA, ['-cp', tmp + ';' + cp, 'BridgeStaticTest'], { encoding: 'utf8' });
  check(out.includes('JVM_BRIEF_ERR_OK'), '[JVM 行为] briefErr 三类输入均单行且 ≤160 字符');
} else {
  check(false, '[字节码] 未找到编译产物，请先 gradle assembleDebug');
}

check(/private static Uri parentDocFromTree\(Uri tree\)/.test(src) &&
      /DocumentsContract\.getTreeDocumentId\(tree\)/.test(src) &&
      /DocumentsContract\.buildDocumentUriUsingTree\(tree, treeId\)/.test(src),
      '[源码] SAF tree URI 经 getTreeDocumentId + buildDocumentUriUsingTree 转 document URI');
check(/createDocument\(getContentResolver\(\), parentDocFromTree\(picked\)/.test(src),
      '[源码] 多份保存传入父目录 document URI 而非 tree URI');

console.log(`验证：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
