package com.assignify.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.util.Map;

/** What the web part of the app can ask Android to do. See src/lib/native.ts. */
@CapacitorPlugin(name = "Assignify")
public class AssignifyPlugin extends Plugin {

    private FileStore store;

    @Override
    public void load() {
        // Not in backups: old unsent changes restored on a new phone could undo newer ones
        store = new FileStore(new File(getContext().getNoBackupFilesDir(), "store"));
    }

    @PluginMethod
    public void storeLoad(PluginCall call) {
        JSObject entries = new JSObject();
        for (Map.Entry<String, String> entry : store.all().entrySet()) entries.put(entry.getKey(), entry.getValue());
        call.resolve(new JSObject().put("entries", entries));
    }

    @PluginMethod
    public void storeSet(PluginCall call) {
        try {
            store.set(call.getString("key", ""), call.getString("value"));
            call.resolve();
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Could not save");
        }
    }
}
