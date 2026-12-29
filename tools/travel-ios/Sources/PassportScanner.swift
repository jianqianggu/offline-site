import AVFoundation
import UIKit
import Vision

@MainActor final class PassportScanner: UIViewController {
    private let feed = CameraFeed()
    private lazy var preview = AVCaptureVideoPreviewLayer(session: feed.session)
    private let viewport = UIView()
    private let read = UIButton(configuration: .filled())
    private var reply: CheckedContinuation<String, Error>?

    static func scan(from presenter: UIViewController) async throws -> String {
        guard AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) != nil else {
            throw TravelError("A rear camera is required. Enter passport details manually.")
        }
        guard await AVCaptureDevice.requestAccess(for: .video) else {
            throw TravelError("Enable the camera in Settings or enter passport details manually.")
        }
        guard presenter.presentedViewController == nil, presenter.view.window != nil else {
            throw TravelError("Return to Offline Travel and try again.")
        }
        return try await withCheckedThrowingContinuation { reply in
            let scanner = PassportScanner()
            scanner.reply = reply
            scanner.modalPresentationStyle = .fullScreen
            presenter.present(scanner, animated: true)
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let guide = UILabel()
        guide.text = "Hold this iPhone upright. Fill the width with both lines at the bottom of the passport."
        guide.font = .preferredFont(forTextStyle: .body)
        guide.numberOfLines = 0
        guide.textAlignment = .center
        guide.textColor = .white
        preview.videoGravity = .resizeAspect
        viewport.layer.addSublayer(preview)
        read.setTitle("Read lines", for: .normal)
        read.addTarget(self, action: #selector(capture), for: .touchUpInside)
        let cancel = UIButton(type: .system)
        cancel.setTitle("Cancel", for: .normal)
        cancel.addTarget(self, action: #selector(cancelScan), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [guide, viewport, read, cancel])
        stack.axis = .vertical
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 12),
            stack.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -12),
            stack.topAnchor.constraint(equalTo: safe.topAnchor, constant: 12),
            stack.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -12)
        ])
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview.frame = viewport.bounds
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        feed.start { [weak self] result in self?.finish(result) }
    }

    @objc private func capture() {
        read.isEnabled = false
        read.setTitle("Reading…", for: .normal)
        feed.capture()
    }

    @objc private func cancelScan() { finish(.failure(TravelError("Scan cancelled."))) }

    private func finish(_ result: Result<String, TravelError>) {
        guard let reply else { return }
        self.reply = nil
        feed.stop()
        dismiss(animated: true) { reply.resume(with: result.mapError { $0 as Error }) }
    }
}

// Session configuration, reading the requested frame and OCR all run on one serial queue.
// No still-photo output, photo library, temporary files or image data passed into WebKit.
private final class CameraFeed: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "sg.offline.travel.camera", qos: .userInitiated)
    private var requested = false
    private var completion: (@MainActor (Result<String, TravelError>) -> Void)?
    private let unavailable = TravelError("Camera unavailable. Try again or enter passport details manually.")

    func start(_ completion: @escaping @MainActor (Result<String, TravelError>) -> Void) {
        queue.async { [self] in
            self.completion = completion
            let output = AVCaptureVideoDataOutput()
            output.alwaysDiscardsLateVideoFrames = true
            guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
                  let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else {
                return finish(.failure(unavailable))
            }
            session.addInput(input)
            if session.canSetSessionPreset(.hd4K3840x2160) { session.sessionPreset = .hd4K3840x2160 }
            guard session.canAddOutput(output) else { return finish(.failure(unavailable)) }
            session.addOutput(output)
            guard let video = output.connection(with: .video), video.isVideoRotationAngleSupported(90) else {
                return finish(.failure(unavailable))
            }
            video.videoRotationAngle = 90 // Portrait-only iPhone, rear camera.
            output.setSampleBufferDelegate(self, queue: queue)
            session.startRunning()
            if !session.isRunning { finish(.failure(unavailable)) }
        }
    }

    func capture() {
        queue.async { [self] in
            requested = true
            queue.asyncAfter(deadline: .now() + 4) { [weak self] in
                guard let self, self.requested else { return }
                self.finish(.failure(self.unavailable))
            }
        }
    }

    func stop() {
        queue.async { [self] in
            completion = nil
            requested = false
            session.stopRunning()
        }
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
                       from connection: AVCaptureConnection) {
        guard requested, let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        requested = false
        do {
            let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: .up, options: [:])
            finish(.success(try PassportLines.recognize(handler)))
        } catch let error as TravelError {
            finish(.failure(error))
        } catch {
            finish(.failure(TravelError("On-device text recognition failed. Try again or enter manually.")))
        }
    }

    private func finish(_ result: Result<String, TravelError>) {
        guard let completion else { return }
        self.completion = nil
        DispatchQueue.main.async { completion(result) }
    }
}
