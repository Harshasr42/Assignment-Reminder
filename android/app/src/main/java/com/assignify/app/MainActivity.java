package com.assignify.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // When Android brings back an app it had closed, it repeats the intent that first
        // opened it. Without this, an old reminder would open its task again.
        boolean fromRecents = (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (savedInstanceState != null || fromRecents) setIntent(new Intent(Intent.ACTION_MAIN));
        registerPlugin(AssignifyPlugin.class);
        super.onCreate(savedInstanceState);
        // Shown until the page is drawn. White would flash in the dark theme.
        if (bridge != null) bridge.getWebView().setBackgroundColor(getColor(R.color.paper));
    }
}
