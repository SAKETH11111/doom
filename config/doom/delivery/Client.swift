import Foundation
import CryptoKit
import Darwin

private let fm = FileManager.default
private let channel = "doom-mac-arm64-v1"
private let feed = "https://github.com/SAKETH11111/doom/releases"
private let trust = "STUDIO_PUBLIC_KEY"
private let minimumBuild = 1798699720
private struct Refusal: Error, CustomStringConvertible {
    var description: String
    init(_ reason: String) { description = reason }
}
private func require(_ ok: Bool, _ message: String) throws {
    if !ok { throw Refusal(message) }
}
private struct Signed: Decodable { let payload, signature: Data }
private struct Build: Codable {
    let commit: String
    let sequence: Int
}
private struct Manifest: Decodable {
    let commit, channel, sha256: String
    let sequence, bytes: Int
}
private struct Transaction: Codable {
    let old, new: UInt64
    let sequence: Int
}

private func inode(_ url: URL) throws -> UInt64 {
    let a = try fm.attributesOfItem(atPath: url.path)
    try require(a[.type] as? FileAttributeType == .typeDirectory, "Expected a bundle directory")
    guard let n = a[.systemFileNumber] as? NSNumber else { throw Refusal("Missing file identity") }
    return n.uint64Value
}

private func swap(_ a: URL, _ b: URL) throws {
    guard renamex_np(a.path, b.path, UInt32(RENAME_SWAP)) == 0 else {
        throw Refusal("Cannot exchange applications (errno \(errno))")
    }
}

private func write<T: Encodable>(_ object: T, _ url: URL) throws {
    let data = try JSONEncoder().encode(object)
    let stage = url.appendingPathExtension(UUID().uuidString)
    defer { try? fm.removeItem(at: stage) }
    try data.write(to: stage, options: .withoutOverwriting)
    let file = try FileHandle(forWritingTo: stage)
    defer { try? file.close() }
    try file.synchronize()
    guard rename(stage.path, url.path) == 0 else { throw Refusal("Cannot write update receipt") }
}

private func read<T: Decodable>(_ type: T.Type, _ url: URL) throws -> T {
    try JSONDecoder().decode(type, from: Data(contentsOf: url))
}

private func digest(_ url: URL) throws -> String {
    let file = try FileHandle(forReadingFrom: url)
    defer { try? file.close() }
    var hash = SHA256()
    while let block = try file.read(upToCount: 1_048_576), !block.isEmpty { hash.update(data: block) }
    return hash.finalize().map { String(format: "%02x", $0) }.joined()
}

private let clean = ["PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "LANG":"en_US.UTF-8",
                     "ORCA_BACKGROUND_LAUNCH":"1"]
@discardableResult
private func run(_ file: String, _ args: [String], env: [String:String] = clean,
                 limit: Int = 60) throws -> Int32 {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: file)
    task.arguments = args
    task.environment = env
    task.currentDirectoryURL = URL(fileURLWithPath: "/")
    task.standardInput = FileHandle.nullDevice
    task.standardOutput = FileHandle.nullDevice
    task.standardError = FileHandle.nullDevice
    let done = DispatchSemaphore(value: 0)
    task.terminationHandler = { _ in done.signal() }
    try task.run()
    if done.wait(timeout: .now() + .seconds(limit)) == .timedOut {
        task.terminate()
        if done.wait(timeout: .now() + 3) == .timedOut && task.isRunning {
            kill(task.processIdentifier, SIGKILL)
        }
        throw Refusal("Timed out waiting for \(task.executableURL!.lastPathComponent)")
    }
    try require(task.terminationStatus == 0, "\(task.executableURL!.lastPathComponent) exited \(task.terminationStatus)")
    return task.processIdentifier
}

private func locked(_ url: URL, _ body: () throws -> Void) throws {
    let fd = open(url.path, O_CREAT | O_RDWR | O_NOFOLLOW | O_CLOEXEC, 0o600)
    guard fd >= 0 else { throw Refusal("Cannot open update lock") }
    defer { close(fd) }
    try require(flock(fd, LOCK_EX | LOCK_NB) == 0, "Doom is busy")
    try body()
}

private func remove(_ file: URL) throws {
    if fm.fileExists(atPath: file.path) { try fm.removeItem(at: file) }
}

private struct Installer {
    let applications: URL
    var live: URL { applications.appendingPathComponent("Doom.app") }
    var state: URL { applications.appendingPathComponent(".doom-delivery.noindex") }
    var slot: URL { state.appendingPathComponent("candidate/Doom.app") }
    var pending: URL { state.appendingPathComponent("pending.json") }
    var accepted: URL { state.appendingPathComponent("accepted.json") }
    var rejected: URL { state.appendingPathComponent("rejected.json") }
    var bootstrap: URL { state.appendingPathComponent("bootstrap") }
    var activity: URL { state.appendingPathComponent("activity") }

    func fetch(_ name: String, _ remote: String, _ max: Int) throws -> URL {
        let file = state.appendingPathComponent(name)
        try remove(file)
        if fm.fileExists(atPath:bootstrap.appendingPathComponent("channel.json").path) {
            try fm.copyItem(at:bootstrap.appendingPathComponent(name),to:file)
            return file
        }
        #if REHEARSAL
        try fm.copyItem(at: URL(fileURLWithPath: CommandLine.arguments[2]).appendingPathComponent(name), to: file)
        #else
        try run("/usr/bin/curl", ["-q","--silent","--fail","--location","--proto","=https","--proto-redir","=https",
                 "--connect-timeout","10","--max-time","300","--max-filesize",String(max),"--output",file.path,remote], limit: 310)
        #endif
        return file
    }

    func verify(_ bundle: URL) throws {
        _ = try inode(bundle)
        try run("/usr/bin/codesign", ["--verify","--deep","--strict","-R","=identifier \"com.intent.doom\"",bundle.path])
    }

    func trial(_ bundle: URL) throws {
        let id = String(UUID().uuidString.replacingOccurrences(of:"-",with:"").lowercased().prefix(12))
        let profile = fm.homeDirectoryForCurrentUser.appendingPathComponent(".cache/dm-\(id)")
        try require(!fm.fileExists(atPath:profile.path), "Probe directory exists")
        defer { try? remove(profile) }
        let env = clean.merging(["DOOM_PROBE":id,"DOOM_TRIAL":"1","DOOM_OFFLINE":"1"]) { _, b in b }
        let pid = try run(bundle.appendingPathComponent("Contents/MacOS/Doom").path,
                          ["--noerrdialogs","--disable-gpu"],env:env,limit:24)
        let receipt = try String(contentsOf:profile.appendingPathComponent("data/trial-ready"),encoding:.utf8)
        try require(receipt == String(pid), "The desktop did not finish starting")
    }

    func idle() throws {
        // Earlier versions predate the shared activity lock. Include detached terminal hosts.
        let ps = Process(), pipe = Pipe()
        ps.executableURL = URL(fileURLWithPath:"/bin/ps")
        ps.arguments = ["-axo","comm="]
        ps.environment = clean
        ps.standardOutput = pipe
        try ps.run()
        let table = pipe.fileHandleForReading.readDataToEndOfFile()
        ps.waitUntilExit()
        try require(ps.terminationStatus == 0 && !table.isEmpty, "Cannot confirm idle state")
        let paths = String(decoding:table,as:UTF8.self)
        try require(!paths.contains(live.path + "/") && !paths.contains(slot.path + "/"), "Doom is in use")
    }

    func restore(_ op: Transaction) throws {
        let current = try inode(live), other = try inode(slot)
        if current == op.new && other == op.old {
            try swap(live,slot)
        } else {
            try require(current == op.old && other == op.new,"Bundle identities changed")
        }
        try remove(pending)
    }

    func accept() throws {
        guard rename(pending.path,accepted.path)==0 else { throw Refusal("Could not commit the update") }
    }

    func recover() throws {
        let current = try inode(live)
        guard let op = try? read(Transaction.self,pending), current == op.new || current == op.old else {
            // An independent reinstall outweighs a stale journal. Keep both bundles for inspection.
            try verify(live)
            try fm.moveItem(at:pending,to:state.appendingPathComponent("superseded-\(UUID().uuidString).json"))
            return
        }
        if current == op.old {
            try remove(pending)
            return
        }
        do {
            try verify(live)
            try trial(live)
        } catch {
            try verify(slot)
            try restore(op)
            print("Restored the previous app")
            return
        }
        // A working release might already have opened the profile after a power cut.
        try accept()
        print("Confirmed the interrupted update")
    }

    func update() throws {
        try fm.createDirectory(at:state,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        try locked(state.appendingPathComponent("updating")) {
            if fm.fileExists(atPath:pending.path) {
                try locked(activity) {
                    try idle()
                    try recover()
                }
                return
            }
            try idle()
            let index = try fetch("channel.json",feed + "/latest/download/channel.json",65536)
            let envelope = try read(Signed.self,index)
            let key = try Curve25519.Signing.PublicKey(rawRepresentation:Data(base64Encoded:trust)!)
            try require(key.isValidSignature(envelope.signature,for:envelope.payload),"Untrusted update")
            let next = try JSONDecoder().decode(Manifest.self,from:envelope.payload)
            try require(next.channel == channel && next.commit.range(of:"^[0-9a-f]{40}$",options:.regularExpression) != nil &&
                        next.bytes > 0 && next.bytes < 2_000_000_000, "Wrong channel or invalid manifest")
            let receipt = live.appendingPathComponent("Contents/Resources/doom-build.json")
            let current = fm.fileExists(atPath:receipt.path) ? try read(Build.self,receipt).sequence : minimumBuild
            let high = fm.fileExists(atPath:accepted.path) ? try read(Transaction.self,accepted).sequence : minimumBuild
            if next.sequence <= max(current,high) {
                try remove(bootstrap)
                throw Refusal("Already current or stale release")
            }
            if fm.fileExists(atPath:rejected.path) {
                try require(next.commit != (try read(String.self,rejected)), "Previously failed build")
            }
            try verify(live)
            defer { try? remove(state.appendingPathComponent("Doom.zip")) }
            let archive = try fetch("Doom.zip",feed + "/download/doom-\(next.commit)/Doom.zip",next.bytes)
            let size = try archive.resourceValues(forKeys:[.fileSizeKey]).fileSize
            try require(size == next.bytes, "Truncated update")
            try require(try digest(archive) == next.sha256, "Damaged update")
            let work = state.appendingPathComponent("incoming")
            try remove(work)
            try fm.createDirectory(at:work,withIntermediateDirectories:false)
            defer { try? remove(work) }
            try run("/usr/bin/ditto",["-x","-k",archive.path,work.path],limit:180)
            let incoming = work.appendingPathComponent("Doom.app")
            try verify(incoming)
            let staged = try read(Build.self,incoming.appendingPathComponent("Contents/Resources/doom-build.json"))
            try require(staged.sequence == next.sequence && staged.commit == next.commit,"Release identity mismatch")
            try trial(incoming)
            try locked(activity) {
                try idle()
                let parent = slot.deletingLastPathComponent()
                if fm.fileExists(atPath:parent.path) { try swap(work,parent) }
                else { try fm.moveItem(at:work,to:parent) }
                let op = Transaction(old:try inode(live),new:try inode(slot),sequence:next.sequence)
                try write(op,pending)
                do {
                    try swap(live,slot)
                    #if REHEARSAL
                    switch CommandLine.arguments.last {
                    case "power": _exit(82)
                    case "full": throw POSIXError(.ENOSPC)
                    case "launch": try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: live.appendingPathComponent("Contents/MacOS/Doom").path)
                    default: break
                    }
                    #endif
                    try trial(live)
                    try accept()
                } catch {
                    try restore(op)
                    if !(error is POSIXError) { try? write(next.commit,rejected) }
                    throw error
                }
            }
            try? remove(bootstrap)
            print("Updated Doom to \(next.commit.prefix(12))")
        }
    }
}

do {
    #if REHEARSAL
    let apps = URL(fileURLWithPath:CommandLine.arguments[1])
    #else
    let apps = fm.homeDirectoryForCurrentUser.appendingPathComponent("Applications")
    #endif
    try Installer(applications:apps).update()
} catch {
    print("Doom update deferred. \(error)")
    exit(1)
}
