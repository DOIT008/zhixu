// Shiki 长尾语言包：首屏不加载，页面空闲时由 app.js 动态插入并注入核心包。
// 打成独立 IIFE 放到 src/renderer/vendor/shiki-extra.js，保持离线可用。
import scss from '@shikijs/langs/scss';
import less from '@shikijs/langs/less';
import toml from '@shikijs/langs/toml';
import powershell from '@shikijs/langs/powershell';
import c from '@shikijs/langs/c';
import cpp from '@shikijs/langs/cpp';
import csharp from '@shikijs/langs/csharp';
import php from '@shikijs/langs/php';
import ruby from '@shikijs/langs/ruby';
import swift from '@shikijs/langs/swift';
import kotlin from '@shikijs/langs/kotlin';
import dockerfile from '@shikijs/langs/dockerfile';
import nginx from '@shikijs/langs/nginx';
import graphql from '@shikijs/langs/graphql';
import ini from '@shikijs/langs/ini';
import lua from '@shikijs/langs/lua';
import dart from '@shikijs/langs/dart';
import scala from '@shikijs/langs/scala';
import r from '@shikijs/langs/r';
import perl from '@shikijs/langs/perl';
import objectivec from '@shikijs/langs/objective-c';

window.ShikiExtraLangs = [
  scss, less, toml, powershell, c, cpp, csharp, php, ruby, swift,
  kotlin, dockerfile, nginx, graphql, ini, lua, dart, scala, r, perl, objectivec,
];
