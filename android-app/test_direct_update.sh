#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
cat > "$temp/DirectUpdateTest.java" <<'JAVA'
package pt.meteofox.visual;
public class DirectUpdateTest {
    private static final String GOOD = "https://github.com/dfraposo1991-lang/MeteoFox/releases/download/android-stable/";
    private static void reject(String name, String url, String state, long code) {
        if (DirectUpdatePolicy.candidate(name, url, state, code) != null) throw new AssertionError(url);
    }
    public static void main(String[] args) {
        String name="MeteoFox-1.0.2-c3.apk";
        DirectUpdatePolicy.Candidate good=DirectUpdatePolicy.candidate(name, GOOD+name, "uploaded", 2);
        if (good==null || good.code!=3 || !good.version.equals("1.0.2")) throw new AssertionError();
        if (!DirectUpdatePolicy.stable("android-stable", false, false) || DirectUpdatePolicy.stable("android-alpha",false,false) ||
            DirectUpdatePolicy.stable("android-stable",true,false) || DirectUpdatePolicy.stable("android-stable",false,true)) throw new AssertionError();
        reject(name,GOOD+name,"uploaded",3);
        reject(name,GOOD+name,"uploaded",4);
        reject(name,GOOD+name,"new",2);
        reject(name,GOOD+name+"?x=1","uploaded",2);
        reject(name,"http://github.com/dfraposo1991-lang/MeteoFox/releases/download/android-stable/"+name,"uploaded",2);
        reject(name,GOOD.replace("github.com","github.com.evil.test")+name,"uploaded",2);
        reject(name,GOOD.replace("MeteoFox/releases","Other/releases")+name,"uploaded",2);
        reject(name,GOOD.replace("android-stable","android-beta")+name,"uploaded",2);
        for (String invalid:new String[]{"MeteoFox-1.0.2-rc-c3.apk","MeteoFox-1.0.2-c03.apk","MeteoFox-1.0.2-c2147483648.apk","MeteoFox-01.0.2-c3.apk","MeteoFox-1.0.2-c3.apk.zip","MeteoFox-1.0.2-c3.APK","MeteoFox-1.0.2-c9999999999.apk"})
            reject(invalid,GOOD+invalid,"uploaded",2);
        System.out.println("PASS: optional direct update policy restricts repository/tag/asset/version");
    }
}
JAVA
java -m jdk.compiler/com.sun.tools.javac.Main -d "$temp" native/DirectUpdatePolicy.java "$temp/DirectUpdateTest.java"
java -cp "$temp" pt.meteofox.visual.DirectUpdateTest
