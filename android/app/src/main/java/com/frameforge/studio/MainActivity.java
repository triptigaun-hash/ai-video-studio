package com.frameforge.studio;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.VideoView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int BACKGROUND = Color.rgb(9, 11, 18);
    private static final int SURFACE = Color.rgb(18, 21, 32);
    private static final int TEXT = Color.rgb(241, 240, 250);
    private static final int MUTED = Color.rgb(156, 157, 175);
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private EditText apiUrl;
    private EditText accessCode;
    private EditText prompt;
    private Spinner direction;
    private TextView status;
    private Button generate;
    private VideoView video;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(BACKGROUND);
        getWindow().setNavigationBarColor(BACKGROUND);
        buildScreen();
    }

    private void buildScreen() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BACKGROUND);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(22), dp(28), dp(22), dp(28));
        scroll.addView(page);

        TextView logo = text("✦  FRAMEFORGE", 13, Color.rgb(190, 166, 255));
        logo.setLetterSpacing(0.13f);
        page.addView(logo, margin(WRAP, dp(36), 0, 0, 0, 14));
        TextView title = text("Make your story\nimpossible to ignore.", 31, TEXT);
        title.setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL));
        page.addView(title, margin(WRAP, WRAP, 0, 0, 0, 8));
        page.addView(text("Turn a script or an idea into a cinematic AI video.", 14, MUTED),
                margin(WRAP, WRAP, 0, 0, 0, 24));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(17), dp(18), dp(17), dp(17));
        card.setBackgroundColor(SURFACE);
        page.addView(card, margin(MATCH, WRAP, 0, 0, 0, 16));

        card.addView(text("YOUR SCENE", 11, Color.rgb(183, 162, 255)), margin(WRAP, WRAP, 0, 0, 0, 10));
        prompt = new EditText(this);
        prompt.setHint("Describe the story, setting, action, and mood...");
        prompt.setHintTextColor(Color.rgb(107, 111, 128));
        prompt.setTextColor(TEXT);
        prompt.setTextSize(15);
        prompt.setGravity(Gravity.TOP | Gravity.START);
        prompt.setMinLines(6);
        prompt.setPadding(dp(12), dp(12), dp(12), dp(12));
        prompt.setBackgroundColor(Color.rgb(11, 13, 21));
        card.addView(prompt, margin(MATCH, WRAP, 0, 0, 0, 17));

        card.addView(text("VISUAL DIRECTION", 10, MUTED), margin(WRAP, WRAP, 0, 0, 0, 7));
        direction = new Spinner(this);
        String[] looks = {
                "Cinematic 3D animation",
                "Photorealistic cinematic video",
                "Stylized animated short film",
                "Epic fantasy cinematic video"
        };
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, looks);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        direction.setAdapter(adapter);
        card.addView(direction, margin(MATCH, dp(48), 0, 0, 0, 16));

        TextView settingsTitle = text("BACKEND SETTINGS", 10, Color.rgb(183, 162, 255));
        card.addView(settingsTitle, margin(WRAP, WRAP, 0, 0, 0, 9));
        apiUrl = field("HTTPS backend URL");
        apiUrl.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        if (!BuildConfig.API_BASE_URL.isEmpty()) apiUrl.setText(BuildConfig.API_BASE_URL);
        card.addView(apiUrl, margin(MATCH, dp(48), 0, 0, 0, 10));
        accessCode = field("App access code");
        accessCode.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        card.addView(accessCode, margin(MATCH, dp(48), 0, 0, 0, 16));

        generate = new Button(this);
        generate.setText("✦   Generate video");
        generate.setTextColor(Color.rgb(20, 14, 33));
        generate.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(190, 166, 255)));
        card.addView(generate, margin(MATCH, dp(50), 0, 0, 0, 9));
        card.addView(text("Provider generation may take time and incur charges.", 11, MUTED),
                margin(WRAP, WRAP, 0, 0, 0, 3));

        status = text("Waiting for your first scene.", 13, MUTED);
        page.addView(status, margin(MATCH, WRAP, 2, 0, 0, 12));
        video = new VideoView(this);
        video.setVisibility(View.GONE);
        page.addView(video, margin(MATCH, dp(240), 0, 0, 0, 0));
        generate.setOnClickListener(view -> startGeneration());
        setContentView(scroll);
    }

    private void startGeneration() {
        String base = apiUrl.getText().toString().trim().replaceAll("/+$", "");
        String token = accessCode.getText().toString().trim();
        String scene = prompt.getText().toString().trim();
        if (base.isEmpty() || token.isEmpty()) {
            setStatus("Enter the backend URL and app access code.", true);
            return;
        }
        if (scene.length() < 8) {
            setStatus("Add more detail to your scene first.", true);
            return;
        }
        Uri backendUri = Uri.parse(base);
        if (!"https".equals(backendUri.getScheme())) {
            setStatus("Use an HTTPS backend URL.", true);
            return;
        }

        String look = direction.getSelectedItem().toString();
        generate.setEnabled(false);
        video.setVisibility(View.GONE);
        setStatus("Sending your scene to the video model…", false);
        worker.execute(() -> {
            try {
                JSONObject request = new JSONObject();
                request.put("prompt", scene);
                request.put("direction", look);
                JSONObject created = apiCall(base + "/api/generations", "POST", token, request);
                String id = created.optString("id");
                if (id.isEmpty()) throw new IllegalStateException("The provider did not return a generation ID.");
                JSONObject result = pollUntilDone(base, token, id);
                JSONArray urls = result.optJSONArray("videoUrls");
                if (urls == null || urls.length() == 0) throw new IllegalStateException("The model returned no video URL.");
                String videoUrl = urls.getString(0);
                runOnUiThread(() -> {
                    setStatus("Your video is ready.");
                    video.setOnPreparedListener(mediaPlayer -> video.start());
                    video.setVideoURI(Uri.parse(videoUrl));
                    video.setVisibility(View.VISIBLE);
                    generate.setEnabled(true);
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    setStatus(error.getMessage() == null ? "Video generation failed." : error.getMessage(), true);
                    generate.setEnabled(true);
                });
            }
        });
    }

    private JSONObject pollUntilDone(String base, String token, String id) throws Exception {
        long deadline = System.currentTimeMillis() + 12 * 60 * 1000;
        while (System.currentTimeMillis() < deadline) {
            JSONObject prediction = apiCall(base + "/api/generations/" + id, "GET", token, null);
            String state = prediction.optString("status", "processing");
            if ("succeeded".equals(state)) return prediction;
            if ("failed".equals(state) || "canceled".equals(state)) {
                throw new IllegalStateException(prediction.optString("error", "Video generation " + state + "."));
            }
            String message = "Creating your video… " + state;
            runOnUiThread(() -> setStatus(message, false));
            Thread.sleep(4000);
        }
        throw new IllegalStateException("Generation is taking longer than expected; check the provider dashboard.");
    }

    private JSONObject apiCall(String address, String method, String token, JSONObject body) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setRequestMethod(method);
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(65000);
        connection.setRequestProperty("Authorization", "Bearer " + token);
        connection.setRequestProperty("Accept", "application/json");
        if (body != null) {
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            try (OutputStream output = connection.getOutputStream()) {
                output.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
        }
        int statusCode = connection.getResponseCode();
        InputStream stream = statusCode < 400 ? connection.getInputStream() : connection.getErrorStream();
        String responseText = readText(stream);
        connection.disconnect();
        JSONObject payload = new JSONObject(responseText);
        if (statusCode < 200 || statusCode >= 300) {
            throw new IllegalStateException(payload.optString("error", "Request failed (" + statusCode + ")."));
        }
        return payload;
    }

    private String readText(InputStream stream) throws Exception {
        if (stream == null) return "{}";
        try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return output.toString(StandardCharsets.UTF_8.name());
        }
    }

    private EditText field(String hint) {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setHint(hint);
        input.setHintTextColor(Color.rgb(107, 111, 128));
        input.setTextColor(TEXT);
        input.setTextSize(13);
        input.setPadding(dp(12), 0, dp(12), 0);
        input.setBackgroundColor(Color.rgb(11, 13, 21));
        return input;
    }

    private TextView text(String value, int size, int color) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        return view;
    }

    private void setStatus(String message, boolean error) {
        status.setText(message);
        status.setTextColor(error ? Color.rgb(255, 142, 142) : MUTED);
    }

    private LinearLayout.LayoutParams margin(int width, int height, int left, int top, int right, int bottom) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(width, height);
        params.setMargins(dp(left), dp(top), dp(right), dp(bottom));
        return params;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onDestroy() {
        worker.shutdownNow();
        super.onDestroy();
    }

    private static final int MATCH = LinearLayout.LayoutParams.MATCH_PARENT;
    private static final int WRAP = LinearLayout.LayoutParams.WRAP_CONTENT;
}
