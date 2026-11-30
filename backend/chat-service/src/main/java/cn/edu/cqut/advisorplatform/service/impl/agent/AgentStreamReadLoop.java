package cn.edu.cqut.advisorplatform.service.impl.agent;

import cn.edu.cqut.advisorplatform.service.model.ChatStreamProxyResult;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@RequiredArgsConstructor
class AgentStreamReadLoop {

  private final AgentStreamEventCollector streamEventCollector;
  private final AgentProxyTransportSupport transportSupport;
  private final AgentStreamClientWriter clientWriter;

  ChatStreamProxyResult read(
      InputStream bodyStream,
      OutputStream outputStream,
      AgentFirstChunkTimeoutGuard firstChunkTimeoutGuard,
      AgentStreamReadState state,
      long startAt,
      long firstChunkTimeoutMs)
      throws IOException {
    byte[] buffer = new byte[8192];
    int read;
    try {
      while ((read = bodyStream.read(buffer)) != -1) {
        firstChunkTimeoutGuard.markFirstByte(startAt);
        String chunk = new String(buffer, 0, read, StandardCharsets.UTF_8);
        state.sseBuffer().append(chunk);

        int before = state.deltaCount().get();
        String firstEventName = extractFirstEventName(state.sseBuffer());
        if (!"message".equals(firstEventName)) {
          ChatStreamProxyResult clientDisconnectedResult =
              clientWriter.write(
                  outputStream,
                  buffer,
                  read,
                  state.assistantText(),
                  state.sources(),
                  state.events());
          if (clientDisconnectedResult != null) {
            return clientDisconnectedResult;
          }
        }
        AgentStreamEventCollector.CollectResult collectResult =
            streamEventCollector.collect(
                state.sseBuffer(),
                state.deltaPreview(),
                state.assistantText(),
                state.sources(),
                state.events(),
                state.sawDoneEvent(),
                state.sawErrorEvent());
        state.deltaCount().addAndGet(collectResult.deltaCount());
        logFirstDelta(state.deltaCount().get(), state.firstDeltaLogged(), before, startAt);
        String protocolEvent;
        while ((protocolEvent = collectResult.protocolEvents().poll()) != null) {
          ChatStreamProxyResult disconnectedResult =
              clientWriter.writeProtocolEvent(outputStream, protocolEvent);
          if (disconnectedResult != null) {
            return new ChatStreamProxyResult(
                state.assistantText().toString(), state.sources(), state.events());
          }
        }
      }
    } catch (IOException io) {
      if (firstChunkTimeoutGuard.isTimedOut()) {
        throw new IOException("agent first chunk timeout after " + firstChunkTimeoutMs + "ms", io);
      }
      throw io;
    }
    return null;
  }

  String getClientWriterMetricsSummary() {
    return clientWriter.getMetrics().summary();
  }

  private String extractFirstEventName(StringBuilder sseBuffer) {
    String text = sseBuffer.toString();
    int eventStart = text.indexOf("event:");
    if (eventStart < 0) {
      return "message";
    }
    int eventEnd = text.indexOf('\n', eventStart);
    return eventEnd < 0
        ? text.substring(eventStart + 6).trim()
        : text.substring(eventStart + 6, eventEnd).trim();
  }

  private void logFirstDelta(
      int deltaCount, AtomicBoolean firstDeltaLogged, int before, long startAt) {
    if (deltaCount > before && firstDeltaLogged.compareAndSet(false, true)) {
      log.info("agent_proxy first_chunk, elapsedMs={}", transportSupport.elapsedSince(startAt));
    }
  }
}
