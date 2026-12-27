package com.assignify.app;

import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * Named text values, one file each. A write either finishes or leaves the old value,
 * even if the phone loses power half way.
 */
final class FileStore {

    private static final String SUFFIX = ".json";

    private final File folder;

    FileStore(File folder) {
        this.folder = folder;
    }

    synchronized String get(String key) {
        try {
            return new String(file(key).readFully(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null; // not saved yet
        }
    }

    synchronized void set(String key, String value) throws IOException {
        AtomicFile file = file(key);
        if (value == null) {
            file.delete();
            return;
        }
        if (!folder.isDirectory() && !folder.mkdirs() && !folder.isDirectory()) throw new IOException("No folder");
        FileOutputStream out = file.startWrite();
        try {
            out.write(value.getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException e) {
            file.failWrite(out);
            throw e;
        }
    }

    synchronized Map<String, String> all() {
        Map<String, String> values = new HashMap<>();
        File[] files = folder.listFiles();
        if (files == null) return values;
        for (File file : files) {
            // An interrupted write can leave only a backup, which readFully() restores
            String name = file.getName().replaceFirst("\\.(bak|new)$", "");
            if (!name.endsWith(SUFFIX)) continue;
            String key = name.substring(0, name.length() - SUFFIX.length()).replace('~', ':');
            String value = get(key);
            if (value != null) values.put(key, value);
        }
        return values;
    }

    private AtomicFile file(String key) {
        if (!key.matches("[A-Za-z0-9_:-]{1,120}")) throw new IllegalArgumentException("Bad key");
        return new AtomicFile(new File(folder, key.replace(':', '~') + SUFFIX));
    }
}
